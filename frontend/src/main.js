import kaplay from "kaplay";
import { fetchPuzzle, loadPuzzle } from "./puzzle.js";
import { monsterStep } from "./monster.js";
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

  handle = initRender(k, puzzle, grid, playerPos, monsterPos, wallOpState);
  refreshOverlays(handle, legalOpIndices(wallOpState, playerPos, monsterPos, trapPos, grid));
  setHud(handle, hudIdle());
}

function doWallOpClick(cell) {
  if (gameOver || inputLocked) return;

  const idx = findWallOpAt(wallOpState, cell, playerPos, monsterPos, trapPos, grid);
  if (idx === -1) return; // not an op, or blocked — silent no-op

  const changed = applyWallOp(wallOpState, idx, grid);
  turnCount++;

  for (const [r, c] of changed) {
    updateTile(handle, grid, r, c);
  }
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
function applyMonsterStep() {
  const next = monsterStep(grid, monsterPos, playerPos);
  const stalled = next[0] === monsterPos[0] && next[1] === monsterPos[1];
  monsterPos = next;
  moveEntity(handle, "monster", next[0], next[1]);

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

function doMonsterTurn() {
  inputLocked = true;

  // Monster takes 1 BFS step per turn
  const r1 = applyMonsterStep();
  if (r1.outcome === "win") return endWin();
  if (r1.outcome === "loss") return endLoss(`CAUGHT on turn ${turnCount}!`);

  // Monster finished its turn without resolving. Recompute legality
  // since it moved, then check for dead-ends.
  const legal = legalOpIndices(wallOpState, playerPos, monsterPos, trapPos, grid);
  refreshOverlays(handle, legal);
  if (legal.size === 0) {
    setHud(handle, "No legal moves — monster advancing…");
    autoAdvance(0);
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
function autoAdvance(stallStreak) {
  if (gameOver) return;

  const r = applyMonsterStep();
  if (r.outcome === "win") return endWin();
  if (r.outcome === "loss") return endLoss(`CAUGHT on turn ${turnCount}!`);

  const nextStreak = r.stalled ? stallStreak + 1 : 0;
  if (nextStreak >= 2) {
    return endLoss("Monster stuck — puzzle unsolvable from this state.");
  }

  k.wait(AUTO_ADVANCE_DELAY, () => autoAdvance(nextStreak));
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
