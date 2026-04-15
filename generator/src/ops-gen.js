/**
 * Wall operation generation — trap-last approach.
 *
 * Instead of placing the trap first and hoping random ops route the monster
 * to it, we:
 * 1. Enumerate all legal single-cell wall ops (no trap exists yet)
 * 2. Pick k ops with type-normalized probability
 * 3. Simulate a random permutation WITHOUT a trap to find where the monster
 *    ends up — that becomes the trap position
 * 4. Verify uniqueness: test all other k!-1 orderings WITH the trap
 * 5. If exactly one ordering wins, we have a valid puzzle
 */

import { monsterStep } from "../../frontend/src/monster.js";
import {
  createWallOpState,
  isOpLegal,
  applyWallOp,
} from "../../frontend/src/wallops.js";
import { simulate } from "./solver.js";
import { shuffle, permutations, deepCopyGrid, pick, bfsPath } from "./utils.js";

const STEP_DIRS = [
  [-1, 0], [1, 0], [0, -1], [0, 1],
];
const DIAG_DIRS = [
  [-1, -1], [-1, 1], [1, -1], [1, 1],
];

/** Sentinel position for trap during trapless simulation. */
const NO_TRAP = [-1, -1];

/**
 * Check if a cell is occupied by player or monster (no trap during enumeration).
 */
function isEntity(r, c, playerPos, monsterPos) {
  return (r === playerPos[0] && c === playerPos[1]) ||
         (r === monsterPos[0] && c === monsterPos[1]);
}

/**
 * Enumerate all single-cell wall ops (slides, rotates, swaps) for the grid.
 * No trap exists yet, so we only avoid player and monster cells.
 */
function enumerateOps(grid, size, playerPos, monsterPos) {
  const ops = [];

  for (let r = 1; r < size - 1; r++) {
    for (let c = 1; c < size - 1; c++) {
      if (grid[r][c] !== "#") continue;
      if (isEntity(r, c, playerPos, monsterPos)) continue;

      // Slides: wall → adjacent floor
      for (const [dr, dc] of STEP_DIRS) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr <= 0 || nr >= size - 1 || nc <= 0 || nc >= size - 1) continue;
        if (grid[nr][nc] !== ".") continue;
        if (isEntity(nr, nc, playerPos, monsterPos)) continue;
        ops.push({ type: "slide", cells_from: [[r, c]], cells_to: [[nr, nc]] });
      }

      // Rotates: wall → diagonal floor, pivoting around an orthogonal wall
      // shared by the source and destination (one of (r,nc) or (nr,c) must
      // be a wall — otherwise this is just a diagonal slide through open
      // space, not a rotation).
      for (const [dr, dc] of DIAG_DIRS) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr <= 0 || nr >= size - 1 || nc <= 0 || nc >= size - 1) continue;
        if (grid[nr][nc] !== ".") continue;
        if (isEntity(nr, nc, playerPos, monsterPos)) continue;
        const pivot1Wall = grid[r][nc] === "#";
        const pivot2Wall = grid[nr][c] === "#";
        if (!pivot1Wall && !pivot2Wall) continue;
        // Tag the chosen pivot so overlap checks know this cell is part of
        // the op's footprint. When both candidates are walls, pick the
        // first (same-row) as the canonical pivot.
        const pivot = pivot1Wall ? [r, nc] : [nr, c];
        ops.push({
          type: "rotate",
          cells_from: [[r, c]],
          cells_to: [[nr, nc]],
          pivot,
        });
      }

      // Swaps: wall exchanges with a non-adjacent floor (manhattan 2–5)
      for (let tr = Math.max(1, r - 4); tr <= Math.min(size - 2, r + 4); tr++) {
        for (let tc = Math.max(1, c - 4); tc <= Math.min(size - 2, c + 4); tc++) {
          if (grid[tr][tc] !== ".") continue;
          const dist = Math.abs(tr - r) + Math.abs(tc - c);
          if (dist <= 1 || dist > 5) continue;
          if (isEntity(tr, tc, playerPos, monsterPos)) continue;
          ops.push({ type: "swap", cells_from: [[r, c]], cells_to: [[tr, tc]] });
        }
      }
    }
  }

  return ops;
}

/**
 * Every cell whose state the op depends on or modifies: cells_from,
 * cells_to, and (for rotates) the pivot wall that must remain intact for
 * the op to execute as a rotation.
 */
function opAffectedCells(op) {
  const cells = [...op.cells_from, ...op.cells_to];
  if (op.type === "rotate" && op.pivot) cells.push(op.pivot);
  return cells;
}

/**
 * Check if any two ops in the set share an affected cell.
 */
function hasOverlappingCells(ops) {
  const seen = new Set();
  for (const op of ops) {
    for (const [r, c] of opAffectedCells(op)) {
      const key = `${r},${c}`;
      if (seen.has(key)) return true;
      seen.add(key);
    }
  }
  return false;
}

/**
 * Compute proximity weight for an op based on its distance to the BFS path.
 * Lower distance → higher weight. weight = 1 / (minDist + 1)^2
 */
function opProximityWeight(op, pathCells) {
  let minDist = Infinity;
  // Check all cells the op touches (both from and to)
  for (const [r, c] of op.cells_from) {
    for (const [pr, pc] of pathCells) {
      const d = Math.abs(r - pr) + Math.abs(c - pc);
      if (d < minDist) minDist = d;
    }
  }
  for (const [r, c] of op.cells_to) {
    for (const [pr, pc] of pathCells) {
      const d = Math.abs(r - pr) + Math.abs(c - pc);
      if (d < minDist) minDist = d;
    }
  }
  if (minDist === Infinity) return 0.01; // fallback for unreachable
  return 1 / ((minDist + 1) * (minDist + 1));
}

/**
 * Weighted random selection from a pool using precomputed weights.
 * Returns the index into the pool array, or -1 if no valid pick.
 */
function weightedPick(pool, weights, rng) {
  let total = 0;
  for (let i = 0; i < pool.length; i++) total += weights[i];
  if (total === 0) return -1;

  let r = rng() * total;
  for (let i = 0; i < pool.length; i++) {
    r -= weights[i];
    if (r <= 0) return i;
  }
  return pool.length - 1;
}

/**
 * Pick k ops with type-normalized probability and proximity weighting.
 * Each op type (slide, rotate, swap) has equal probability of being chosen,
 * then within that type, ops are picked with weight proportional to their
 * proximity to the monster-player BFS path.
 * Returns array of k ops or null if can't fill.
 */
function pickKOps(allOps, k, rng, pathCells) {
  // Group by type, precompute weights
  const byType = { slide: [], rotate: [], swap: [] };
  const weightsByType = { slide: [], rotate: [], swap: [] };
  for (let i = 0; i < allOps.length; i++) {
    const op = allOps[i];
    byType[op.type].push(i);
    weightsByType[op.type].push(opProximityWeight(op, pathCells));
  }

  // Available types (some mazes might have 0 of a type)
  const types = Object.keys(byType).filter((t) => byType[t].length > 0);
  if (types.length === 0) return null;

  const chosen = [];
  const usedIndices = new Set();

  for (let i = 0; i < k; i++) {
    // Pick a random type uniformly among available types
    const type = types[Math.floor(rng() * types.length)];
    const pool = byType[type];
    const weights = weightsByType[type];

    // Zero out weights of already-chosen ops
    const adjWeights = weights.map((w, j) => usedIndices.has(pool[j]) ? 0 : w);

    const pick = weightedPick(pool, adjWeights, rng);
    if (pick === -1) return null;

    const idx = pool[pick];
    usedIndices.add(idx);
    chosen.push(allOps[idx]);
  }

  return chosen;
}

/**
 * Simulate a permutation without a trap. Tracks monster positions.
 *
 * @returns {{ positions: number[][], caught: boolean }}
 *   positions[i] = monster position after step i (length k)
 *   caught = true if monster reached player at any step
 */
function simulateNoTrap(grid, playerPos, monsterPos, ops, ordering) {
  const g = deepCopyGrid(grid);
  const state = createWallOpState(ops);
  let mPos = [...monsterPos];
  const positions = [];
  const k = ordering.length;

  for (let turn = 0; turn < k; turn++) {
    const opIdx = ordering[turn];

    // Check legality (no trap — use sentinel)
    if (!isOpLegal(state.ops[opIdx], playerPos, mPos, NO_TRAP, g)) {
      return { positions, caught: false, illegal: true };
    }

    // Apply the wall op
    applyWallOp(state, opIdx, g);

    // Monster takes 1 BFS step
    const next = monsterStep(g, mPos, playerPos);

    // Monster caught the player
    if (next[0] === playerPos[0] && next[1] === playerPos[1]) {
      positions.push(next);
      return { positions, caught: true, illegal: false };
    }

    mPos = next;
    positions.push([...mPos]);
  }

  return { positions, caught: false, illegal: false };
}

/**
 * Generate k wall operations with a guaranteed unique solution.
 *
 * Uses trap-last approach: simulate first, place trap where monster ends up,
 * then verify uniqueness.
 *
 * @returns {{ ops: object[], solution: number[], trapPos: number[] } | null}
 */
export function generateOps(grid, playerPos, monsterPos, k, rng, timeBudgetMs = 2000) {
  const size = grid.length;
  const deadline = Date.now() + timeBudgetMs;

  // Enumerate all candidate ops once
  const allOps = enumerateOps(grid, size, playerPos, monsterPos);
  if (allOps.length < k) return null;

  // Compute BFS path from monster to player for proximity weighting
  const path = bfsPath(grid, monsterPos, playerPos);
  const pathCells = path || [monsterPos, playerPos]; // fallback if no path

  const indices = Array.from({ length: k }, (_, i) => i);
  const allPerms = permutations(indices);

  // Build set of cells touched by each op candidate (for trap overlap checks)
  function opCellSet(ops) {
    const s = new Set();
    for (const op of ops) {
      for (const [r, c] of opAffectedCells(op)) s.add(`${r},${c}`);
    }
    return s;
  }

  let samplesChecked = 0;

  while (Date.now() < deadline) {
    samplesChecked++;

    // 1. Pick k ops with type-normalized probability
    const chosen = pickKOps(allOps, k, rng, pathCells);
    if (!chosen) continue;

    // 2. Skip if any two ops share a cell
    if (hasOverlappingCells(chosen)) continue;

    // 3. Simulate ALL k! permutations without a trap.
    //    For each perm, record where the monster ends up after k steps.
    //    Group by final position — if exactly 1 perm leads to a position,
    //    that's a candidate for a unique trap placement.
    //    Full verification with the real simulation catches false positives
    //    (e.g., another perm visits the cell at an earlier step).
    const cellSet = opCellSet(chosen);
    const positionMap = new Map(); // "r,c" → [perm, ...]

    for (const perm of allPerms) {
      const result = simulateNoTrap(grid, playerPos, monsterPos, chosen, perm);

      // Skip perms where monster was caught, op was illegal, or incomplete
      if (result.caught || result.illegal || result.positions.length !== k) continue;

      const finalPos = result.positions[k - 1];

      // Skip if final pos is player or monster start
      if (finalPos[0] === playerPos[0] && finalPos[1] === playerPos[1]) continue;
      if (finalPos[0] === monsterPos[0] && finalPos[1] === monsterPos[1]) continue;

      // Skip if trap would overlap with an op's cells
      const key = `${finalPos[0]},${finalPos[1]}`;
      if (cellSet.has(key)) continue;

      if (!positionMap.has(key)) positionMap.set(key, []);
      positionMap.get(key).push(perm);
    }

    // 4. Find positions where exactly 1 perm ends up — those are unique candidates.
    //    Note: another perm might visit this cell at an earlier step, which would
    //    also be a "win". The full verification in step 5 catches these.
    const candidates = [];
    for (const [key, perms] of positionMap) {
      if (perms.length === 1) {
        candidates.push({ key, perm: perms[0] });
      }
    }
    if (candidates.length === 0) continue;

    // 5. Pick a random candidate and verify with the real simulation
    shuffle(candidates, rng);
    for (const { key, perm } of candidates) {
      const [tr, tc] = key.split(",").map(Number);
      const trapPos = [tr, tc];

      // Verify with real simulation (belt-and-suspenders)
      const result = simulate(grid, playerPos, monsterPos, trapPos, chosen, perm);
      if (result !== "win") continue;

      // Double-check: no other perm wins with this trap
      let unique = true;
      for (const otherPerm of allPerms) {
        if (otherPerm.every((v, i) => v === perm[i])) continue;
        if (simulate(grid, playerPos, monsterPos, trapPos, chosen, otherPerm) === "win") {
          unique = false;
          break;
        }
      }
      if (!unique) continue;

      // Success! Reorder ops into solution order
      const orderedOps = perm.map((i) => chosen[i]);
      const solution = Array.from({ length: k }, (_, i) => i);
      return { ops: orderedOps, solution, trapPos };
    }
  }

  console.error(`  [ops-gen] exhausted ${samplesChecked} samples from ${allOps.length} candidate ops`);
  return null;
}
