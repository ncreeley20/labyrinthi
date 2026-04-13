import kaplay from "kaplay";
import { fetchPuzzle, loadPuzzle } from "./puzzle.js";
import { monsterStep, pathThroughWalls } from "./monster.js";
import {
  createWallOpState,
  findWallOpAt,
  applyWallOp,
  legalOpIndices,
} from "./wallops.js";
import { TILESET, buildAtlas } from "./tiles.js";
import {
  initRender,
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
} from "./render.js";

// Game state
let puzzle;
let grid;
let playerPos;
let monsterPos;
let trapPos;
let wallOpState;
let turnCount;
let gameOver;
let inputLocked;
let gameGeneration; // incremented on restart to cancel stale autoAdvance callbacks

// Render handle and KaPlay instance (both set inside boot())
let k;
let handle;

// Seconds between full monster turns during auto-advance.
const AUTO_ADVANCE_DELAY = 0.45;

function hudIdle() {
  return `Turn: ${turnCount}  |  Click a wall op  |  R: restart`;
}

function initGame() {
  if (handle) clearAll(handle);

  puzzle = loadPuzzle();
  grid = puzzle.grid;
  playerPos = [...puzzle.playerStart];
  monsterPos = [...puzzle.monsterStart];
  trapPos = [...puzzle.trap];
  wallOpState = createWallOpState(puzzle.wallOps);
  turnCount = 0;
  gameOver = false;
  inputLocked = false;
  gameGeneration = (gameGeneration || 0) + 1;

  handle = initRender(k, puzzle, grid, playerPos, monsterPos, wallOpState);
  refreshOverlays(handle, legalOpIndices(wallOpState, playerPos, monsterPos, trapPos, grid));
  setHud(handle, hudIdle());
}

async function doWallOpClick(cell) {
  if (gameOver || inputLocked) return;

  const idx = findWallOpAt(wallOpState, cell, playerPos, monsterPos, trapPos, grid);
  if (idx === -1) return; // not an op, or blocked — silent no-op

  inputLocked = true;
  const changed = applyWallOp(wallOpState, idx, grid);
  turnCount++;

  // Animate all tile changes in parallel, then proceed
  await Promise.all(changed.map(([r, c]) => updateTile(handle, grid, r, c)));
  destroyOpMarkers(handle, idx);

  // Recompute legality before monster turn (the grid changed, some other
  // ops may now be legal or illegal).
  refreshOverlays(
    handle,
    legalOpIndices(wallOpState, playerPos, monsterPos, trapPos, grid)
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

function endWin() {
  gameOver = true;
  inputLocked = false;
  setHud(handle, `Monster trapped in ${turnCount} turns! Press R to restart.`);
}

function endLoss(reason) {
  gameOver = true;
  inputLocked = false;
  setHud(handle, `${reason} Press R to restart.`);
}

async function doMonsterTurn() {
  inputLocked = true;

  // Monster takes 1 BFS step per turn
  const r1 = await applyMonsterStep();
  if (r1.outcome === "win") return endWin();
  if (r1.outcome === "loss") return endLoss(`CAUGHT on turn ${turnCount}!`);

  // Monster finished its turn without resolving. Recompute legality
  // since it moved, then check for dead-ends.
  const legal = legalOpIndices(wallOpState, playerPos, monsterPos, trapPos, grid);
  refreshOverlays(handle, legal);
  if (legal.size === 0) {
    setHud(handle, "No legal moves — monster advancing…");
    k.wait(AUTO_ADVANCE_DELAY, () => autoAdvance(0, gameGeneration));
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
  if (gameOver || gen !== gameGeneration) return;

  const r = await applyMonsterStep();
  if (r.outcome === "win") return endWin();
  if (r.outcome === "loss") return endLoss(`CAUGHT on turn ${turnCount}!`);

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
  if (gameOver || gen !== gameGeneration) return;

  setHud(handle, "The monster is enraged!");

  // 1. Rage animation
  await animateMonsterRage(handle);

  if (gameOver || gen !== gameGeneration) return;

  // 2. Find path through walls to the player
  const path = pathThroughWalls(grid, monsterPos, playerPos);
  if (path.length === 0) {
    return endLoss("CAUGHT!");
  }

  // 3. Smash walls and move along the path step by step
  for (const [r, c] of path) {
    if (gameOver || gen !== gameGeneration) return;

    // If this cell is a wall, smash it
    if (grid[r][c] === "#") {
      await animateWallSmash(handle, grid, r, c);
    }

    // If this cell has the trap, destroy it — the enraged monster stomps right through
    if (r === trapPos[0] && c === trapPos[1] && handle.trapObj) {
      handle.trapObj.destroy();
      handle.trapObj = null;
    }

    // Move monster to this cell
    monsterPos = [r, c];
    await moveEntity(handle, "monster", r, c);

    // Small pause between steps for dramatic effect
    await new Promise((resolve) => k.wait(0.1, resolve));
  }

  endLoss(`CAUGHT on turn ${turnCount}!`);
}

/**
 * Boot: fetch the puzzle, then initialize KaPlay with a canvas sized to
 * the puzzle's grid, then load sprites, wire input, and start.
 */
async function boot() {
  await fetchPuzzle();
  const pre = loadPuzzle();

  k = kaplay({
    width: pre.size * TILE_SIZE,
    height: pre.size * TILE_SIZE + HUD_HEIGHT,
    background: [17, 17, 17],
    global: false,
    crisp: true,
  });

  loadRenderAssets(k, TILESET, buildAtlas);

  // Input
  k.onKeyPress("r", () => initGame());
  k.onMousePress("left", () => {
    const pos = k.mousePos();
    const [r, c] = screenToGrid(pos.x, pos.y);
    if (r >= 0 && r < puzzle.size && c >= 0 && c < puzzle.size) {
      doWallOpClick([r, c]);
    }
  });

  initGame();
}

boot();
