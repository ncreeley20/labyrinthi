/**
 * Wall operation generation — sample-and-check approach.
 *
 * Instead of scoring/simulating forward to construct ops, we:
 * 1. Enumerate all legal single-cell wall ops for the initial grid state
 * 2. Randomly pick k of them
 * 3. Try all k! orderings via simulation
 * 4. If exactly one ordering wins (monster hits trap), we have a valid puzzle
 *
 * With k ≤ 5, k! ≤ 120 permutations — trivially fast to check.
 * The loop just keeps sampling random k-op sets until one works or time runs out.
 */

import { simulate } from "./solver.js";
import { shuffle, permutations } from "./utils.js";

const STEP_DIRS = [
  [-1, 0], [1, 0], [0, -1], [0, 1],
];
const DIAG_DIRS = [
  [-1, -1], [-1, 1], [1, -1], [1, 1],
];

/**
 * Check if a cell is occupied by any entity.
 */
function isEntity(r, c, playerPos, monsterPos, trapPos) {
  return (r === playerPos[0] && c === playerPos[1]) ||
         (r === monsterPos[0] && c === monsterPos[1]) ||
         (r === trapPos[0] && c === trapPos[1]);
}

/**
 * Enumerate all single-cell wall ops (slides, rotates, swaps) for the grid.
 * All three types are exhaustively enumerated — this is cheap since we're
 * just building a list, not scoring anything.
 */
function enumerateOps(grid, size, playerPos, monsterPos, trapPos) {
  const ops = [];

  for (let r = 1; r < size - 1; r++) {
    for (let c = 1; c < size - 1; c++) {
      if (grid[r][c] !== "#") continue;
      if (isEntity(r, c, playerPos, monsterPos, trapPos)) continue;

      // Slides: wall → adjacent floor
      for (const [dr, dc] of STEP_DIRS) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr <= 0 || nr >= size - 1 || nc <= 0 || nc >= size - 1) continue;
        if (grid[nr][nc] !== ".") continue;
        if (isEntity(nr, nc, playerPos, monsterPos, trapPos)) continue;
        ops.push({ type: "slide", cells_from: [[r, c]], cells_to: [[nr, nc]] });
      }

      // Rotates: wall → diagonal floor
      for (const [dr, dc] of DIAG_DIRS) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr <= 0 || nr >= size - 1 || nc <= 0 || nc >= size - 1) continue;
        if (grid[nr][nc] !== ".") continue;
        if (isEntity(nr, nc, playerPos, monsterPos, trapPos)) continue;
        ops.push({ type: "rotate", cells_from: [[r, c]], cells_to: [[nr, nc]] });
      }

      // Swaps: wall exchanges with a non-adjacent floor (manhattan 2–5)
      for (let tr = Math.max(1, r - 4); tr <= Math.min(size - 2, r + 4); tr++) {
        for (let tc = Math.max(1, c - 4); tc <= Math.min(size - 2, c + 4); tc++) {
          if (grid[tr][tc] !== ".") continue;
          const dist = Math.abs(tr - r) + Math.abs(tc - c);
          if (dist <= 1 || dist > 5) continue;
          if (isEntity(tr, tc, playerPos, monsterPos, trapPos)) continue;
          ops.push({ type: "swap", cells_from: [[r, c]], cells_to: [[tr, tc]] });
        }
      }
    }
  }

  return ops;
}

/**
 * Check if any two ops in the set share a cell (cells_from or cells_to).
 */
function hasOverlappingCells(ops) {
  const seen = new Set();
  for (const op of ops) {
    for (const [r, c] of op.cells_from) {
      const key = `${r},${c}`;
      if (seen.has(key)) return true;
      seen.add(key);
    }
    for (const [r, c] of op.cells_to) {
      const key = `${r},${c}`;
      if (seen.has(key)) return true;
      seen.add(key);
    }
  }
  return false;
}

/**
 * Generate k wall operations with a guaranteed unique solution.
 *
 * Randomly samples k ops from the candidate pool, checks all k! orderings.
 * If exactly one ordering produces a win, returns that set + solution.
 *
 * @param {number} timeBudgetMs - max time to spend searching
 * @returns {{ ops: object[], solution: number[] } | null}
 */
export function generateOps(grid, playerPos, monsterPos, trapPos, k, rng, timeBudgetMs = 2000) {
  const size = grid.length;
  const deadline = Date.now() + timeBudgetMs;

  // Enumerate all candidate ops once (cheap — just building a list)
  const allOps = enumerateOps(grid, size, playerPos, monsterPos, trapPos);
  if (allOps.length < k) return null;

  const indices = Array.from({ length: k }, (_, i) => i);
  const allPerms = permutations(indices);

  while (Date.now() < deadline) {
    // Pick k random ops (without replacement)
    shuffle(allOps, rng);
    const chosen = allOps.slice(0, k);

    // Skip if any two ops share a cell — overlapping ops produce
    // nonsensical moves (e.g., removing a wall that's already gone)
    if (hasOverlappingCells(chosen)) continue;

    // Try all k! orderings
    let winCount = 0;
    let winPerm = null;

    for (const perm of allPerms) {
      const result = simulate(grid, playerPos, monsterPos, trapPos, chosen, perm);
      if (result === "win") {
        winCount++;
        winPerm = perm;
        if (winCount > 1) break; // Already not unique, skip rest
      }
    }

    if (winCount === 1) {
      // Reorder ops into solution order so wall_ops[0] is played first,
      // wall_ops[1] second, etc. Makes the JSON self-explanatory.
      const orderedOps = winPerm.map((i) => chosen[i]);
      const solution = Array.from({ length: k }, (_, i) => i);
      return { ops: orderedOps, solution };
    }
  }

  return null;
}
