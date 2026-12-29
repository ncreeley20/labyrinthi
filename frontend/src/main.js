import kaplay from "kaplay";
import { fetchManifest, fetchPuzzle, loadPuzzle } from "./puzzle.js";
import { monsterStep, pathThroughWalls } from "./monster.js";
import {
  createWallOpState,
  findWallOpAt,
  applyWallOp,
  legalOpIndices,
} from "./wallops.js";
import { TILESET, TEXT_COLORS, buildAtlas } from "./tiles.js";
import {
  initRender,
  initPhrase,
  animateWordReveal,
  loadRenderAssets,
  updateTile,
  moveEntity,
  destroyOpMarkers,
  refreshOverlays,
  setHud,
  clearAll,
  screenToGrid,
  animateMonsterRage,
  animateWallSmash,
  TILE_SIZE,
  HUD_HEIGHT,
  HEADER_HEIGHT,
} from "./render.js";

// Edit this to reveal the final reward phrase.
const VICTORY_MESSAGE = "Vis Telimus would be proud.";

const HUD = {
  idle: (turnCount) =>
    `Turn: ${turnCount}  |  Click a wall op  |  R: retry  |  Level ${currentLevel + 1}/${manifest.length}`,
  wonIntermediate: "Level complete! N: next level, Q: quit to level 1",
  finalPrompt: "Phrase complete! SPACE: continue, Q: quit to level 1",
  lostHint: "R: retry, Q: quit to level 1",
  victoryHint: "Q: quit to level 1",
};

// Seconds between full monster turns during auto-advance.
const AUTO_ADVANCE_DELAY = 0.45;

// Level progression
let manifest;
let phrase;
let revealedWords;
let currentLevel;

// Current-puzzle state
let puzzle;
let grid;
let playerPos;
let monsterPos;
let trapPos;
let wallOpState;
let turnCount;

// Flow state: "playing" | "won" | "lost" | "victory"
let levelState;
let inputLocked;
let gameGeneration; // incremented on level init to cancel stale autoAdvance callbacks

let k;
let handle;

function hudIdle() {
  return HUD.idle(turnCount);
}

/**
 * Load the given level index: fetch puzzle JSON, clear old render, build
 * fresh game state, and draw. Async because of the fetch.
 */
async function initLevel(index) {
  inputLocked = true;
  gameGeneration = (gameGeneration || 0) + 1;

  if (handle) clearAll(handle);
  k.destroyAll("victory");

  currentLevel = index;
  await fetchPuzzle(manifest[index]);
  puzzle = loadPuzzle();

  grid = puzzle.grid;
  playerPos = [...puzzle.playerStart];
  monsterPos = [...puzzle.monsterStart];
  trapPos = [...puzzle.trap];
  wallOpState = createWallOpState(puzzle.wallOps);
  turnCount = 0;
  levelState = "playing";

  handle = initRender(k, puzzle, grid, playerPos, monsterPos, wallOpState);
  initPhrase(handle, phrase, revealedWords);
  refreshOverlays(
    handle,
    legalOpIndices(wallOpState, playerPos, monsterPos, trapPos, grid),
  );
  setHud(handle, hudIdle());
  inputLocked = false;
}

async function doWallOpClick(cell) {
  if (levelState !== "playing" || inputLocked) return;

  const idx = findWallOpAt(
    wallOpState,
    cell,
    playerPos,
    monsterPos,
    trapPos,
    grid,
  );
  if (idx === -1) return; // not an op, or blocked — silent no-op

  inputLocked = true;
  const changed = applyWallOp(wallOpState, idx, grid);
  turnCount++;

  await Promise.all(changed.map(([r, c]) => updateTile(handle, grid, r, c)));
  destroyOpMarkers(handle, idx);

  refreshOverlays(
    handle,
    legalOpIndices(wallOpState, playerPos, monsterPos, trapPos, grid),
  );

  doMonsterTurn();
}

/**
 * Move the monster one BFS step toward the player. Updates state and
 * returns:
 *   { outcome: "win"  }  — monster stepped on trap
 *   { outcome: "loss" }  — monster stepped on player
 *   { outcome: "ok", stalled: boolean }  — neither
 */
async function applyMonsterStep() {
  const next = monsterStep(grid, monsterPos, playerPos);
  const stalled = next[0] === monsterPos[0] && next[1] === monsterPos[1];
  monsterPos = next;
  await moveEntity(handle, "monster", next[0], next[1]);

  if (next[0] === trapPos[0] && next[1] === trapPos[1]) {
    return { outcome: "win" };
  }
  if (next[0] === playerPos[0] && next[1] === playerPos[1]) {
    return { outcome: "loss" };
  }
  return { outcome: "ok", stalled };
}

async function endWin() {
  inputLocked = true;
  const isFinal = currentLevel >= manifest.length - 1;
  const alreadyRevealed = revealedWords[currentLevel];
  revealedWords[currentLevel] = true;

  if (!alreadyRevealed) {
    await animateWordReveal(handle, currentLevel, phrase[currentLevel]);
  }

  inputLocked = false;
  if (isFinal) {
    levelState = "finalPrompt";
    setHud(handle, HUD.finalPrompt);
    return;
  }
  levelState = "won";
  setHud(handle, HUD.wonIntermediate);
}

function endLoss(reason) {
  levelState = "lost";
  inputLocked = false;
  setHud(handle, `${reason} ${HUD.lostHint}`);
}

async function doMonsterTurn() {
  inputLocked = true;

  const r1 = await applyMonsterStep();
  if (r1.outcome === "win") return endWin();
  if (r1.outcome === "loss") return endLoss(`Caught on turn ${turnCount}!`);

  const legal = legalOpIndices(
    wallOpState,
    playerPos,
    monsterPos,
    trapPos,
    grid,
  );
  refreshOverlays(handle, legal);
  if (legal.size === 0) {
    setHud(handle, "No legal moves — monster advancing…");
    const gen = gameGeneration;
    k.wait(AUTO_ADVANCE_DELAY, () => autoAdvance(0, gen));
    return;
  }

  inputLocked = false;
  setHud(handle, hudIdle());
}

/**
 * No legal ops remain. Drive the monster forward until it wins or loses.
 * `stallStreak` tracks consecutive stalls to break out of unreachable
 * states.
 */
async function autoAdvance(stallStreak, gen) {
  if (levelState !== "playing" || gen !== gameGeneration) return;

  const r = await applyMonsterStep();
  if (r.outcome === "win") return endWin();
  if (r.outcome === "loss") return endLoss(`Caught on turn ${turnCount}!`);

  const nextStreak = r.stalled ? stallStreak + 1 : 0;
  if (nextStreak >= 2) {
    return monsterSmash(gen);
  }

  k.wait(AUTO_ADVANCE_DELAY, () => autoAdvance(nextStreak, gen));
}

/**
 * Monster is stuck — rage animation, smash through walls, catch the player.
 */
async function monsterSmash(gen) {
  if (levelState !== "playing" || gen !== gameGeneration) return;

  setHud(handle, "The monster is enraged!");

  await animateMonsterRage(handle);
  if (levelState !== "playing" || gen !== gameGeneration) return;

  const path = pathThroughWalls(grid, monsterPos, playerPos);
  if (path.length === 0) {
    return endLoss("Caught!");
  }

  for (const [r, c] of path) {
    if (levelState !== "playing" || gen !== gameGeneration) return;

    if (grid[r][c] === "#") {
      await animateWallSmash(handle, grid, r, c);
    }

    if (r === trapPos[0] && c === trapPos[1] && handle.trapObj) {
      handle.trapObj.destroy();
      handle.trapObj = null;
    }

    monsterPos = [r, c];
    await moveEntity(handle, "monster", r, c);

    await new Promise((resolve) => k.wait(0.1, resolve));
  }

  endLoss(`Caught on turn ${turnCount}!`);
}

/**
 * Clear the board and draw the final victory screen. Edit VICTORY_MESSAGE
 * above to change the text shown.
 */
function showVictoryScreen() {
  if (handle) clearAll(handle);
  const canvasW = puzzle.size * TILE_SIZE;
  const canvasH = puzzle.size * TILE_SIZE + HEADER_HEIGHT;
  const fullPhrase = phrase.join(" ");

  k.add([
    k.pos(canvasW / 2, canvasH / 2 - 40),
    k.text(VICTORY_MESSAGE, { size: 28, align: "center" }),
    k.color(...TEXT_COLORS.primary),
    k.anchor("center"),
    "victory",
  ]);
  k.add([
    k.pos(canvasW / 2, canvasH / 2 + 10),
    k.text(fullPhrase, { size: 32, align: "center" }),
    k.color(...TEXT_COLORS.primary),
    k.anchor("center"),
    "victory",
  ]);
  k.add([
    k.pos(canvasW / 2, canvasH / 2 + 60),
    k.text(HUD.victoryHint, { size: 16, align: "center" }),
    k.color(...TEXT_COLORS.primary),
    k.anchor("center"),
    "victory",
  ]);
}

/**
 * Boot: fetch the manifest, size kaplay to the first puzzle, load render
 * assets, wire input, and start level 0.
 */
async function boot() {
  const meta = await fetchManifest();
  manifest = meta.puzzles;
  phrase = meta.phrase;
  revealedWords = new Array(manifest.length).fill(false);

  // Fetch first puzzle just to size the canvas.
  await fetchPuzzle(manifest[0]);
  const pre = loadPuzzle();

  k = kaplay({
    width: pre.size * TILE_SIZE,
    height: pre.size * TILE_SIZE + HUD_HEIGHT + HEADER_HEIGHT,
    background: [17, 17, 17],
    global: false,
    crisp: true,
  });

  loadRenderAssets(k, TILESET, buildAtlas);

  k.onKeyPress("r", () => {
    if (levelState === "playing" || levelState === "lost") {
      initLevel(currentLevel);
    }
  });
  k.onKeyPress("n", () => {
    if (inputLocked) return;
    if (levelState === "won") initLevel(currentLevel + 1);
  });
  k.onKeyPress("space", () => {
    if (inputLocked) return;
    if (levelState === "finalPrompt") {
      levelState = "victory";
      showVictoryScreen();
    }
  });
  k.onKeyPress("q", () => {
    if (inputLocked) return;
    if (
      levelState === "won" ||
      levelState === "lost" ||
      levelState === "victory" ||
      levelState === "finalPrompt"
    ) {
      revealedWords = new Array(manifest.length).fill(false);
      initLevel(0);
    }
  });
  k.onMousePress("left", () => {
    const pos = k.mousePos();
    const [r, c] = screenToGrid(pos.x, pos.y);
    if (
      levelState === "playing" &&
      puzzle &&
      r >= 0 &&
      r < puzzle.size &&
      c >= 0 &&
      c < puzzle.size
    ) {
      doWallOpClick([r, c]);
    }
  });

  k.onUpdate(() => {
    const canvas = k.canvas ?? document.querySelector("canvas");
    if (!canvas) return;
    let pointer = false;
    if (levelState === "playing" && !inputLocked && puzzle) {
      const pos = k.mousePos();
      const [r, c] = screenToGrid(pos.x, pos.y);
      if (r >= 0 && r < puzzle.size && c >= 0 && c < puzzle.size) {
        const idx = findWallOpAt(
          wallOpState,
          [r, c],
          playerPos,
          monsterPos,
          trapPos,
          grid,
        );
        pointer = idx !== -1;
      }
    }
    canvas.style.cursor = pointer ? "pointer" : "default";
  });

  await initLevel(0);
}

boot();
