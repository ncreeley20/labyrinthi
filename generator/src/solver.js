/**
 * Simulation and uniqueness verification.
 *
 * Uses backtracking DFS to explore permutations of wall-ops as a tree,
 * sharing state across branches with apply/undo and pruning early on
 * illegal ops, losses, and duplicate wins.
 */

import { monsterStep } from "../../frontend/src/monster.js";
import {
  createWallOpState,
  isOpLegal,
  applyWallOp,
} from "../../frontend/src/wallops.js";
import { deepCopyGrid } from "./utils.js";

/**
 * Simulate a full game with ops applied in the given ordering.
 *
 * @param {string[][]} grid - initial grid (will be deep-copied)
 * @param {number[]} playerPos
 * @param {number[]} monsterPos
 * @param {number[]} trapPos
 * @param {object[]} wallOps - the wall_ops array from the puzzle
 * @param {number[]} ordering - permutation of [0..k-1]
 * @returns {"win" | "loss"}
 */
export function simulate(grid, playerPos, monsterPos, trapPos, wallOps, ordering) {
  const g = deepCopyGrid(grid);
  const state = createWallOpState(wallOps);
  let mPos = [...monsterPos];
  const k = ordering.length;

  for (let turn = 0; turn < k; turn++) {
    const opIdx = ordering[turn];

    // Check legality (including grid state — cells_from must be walls,
    // cells_to must be floors)
    if (!isOpLegal(state.ops[opIdx], playerPos, mPos, trapPos, g)) {
      return "loss";
    }

    // Apply the wall op
    applyWallOp(state, opIdx, g);

    // Monster takes 1 BFS step
    const next = monsterStep(g, mPos, playerPos);
    if (next[0] === trapPos[0] && next[1] === trapPos[1]) {
      return "win";
    }
    if (next[0] === playerPos[0] && next[1] === playerPos[1]) {
      return "loss";
    }

    mPos = next;
  }

  // All ops used but monster didn't hit trap or player during last turn.
  // Under the 2K+1 constraint this shouldn't happen for the correct solution,
  // but for wrong orderings it means the puzzle didn't resolve — count as loss.
  return "loss";
}

/**
 * Undo a wall op: reverse the grid mutations and clear the used flag.
 */
function undoWallOp(state, index, grid) {
  const op = state.ops[index];
  op.used = false;
  // Reverse: cells_from were walls turned to floors → turn back to walls
  for (const [r, c] of op.cells_from) {
    grid[r][c] = "#";
  }
  // Reverse: cells_to were floors turned to walls → turn back to floors
  for (const [r, c] of op.cells_to) {
    grid[r][c] = ".";
  }
}

/**
 * Verify that a puzzle has a unique solution using backtracking DFS.
 *
 * Instead of generating all k! permutations, we build the permutation tree
 * incrementally. At each depth we try each unused op, prune illegal moves
 * and losses, and bail out as soon as we find more than 1 winning permutation.
 *
 * @returns {{ valid: boolean, winCount: number, winningPerms: number[][] }}
 */
export function verify(grid, playerPos, monsterPos, trapPos, wallOps, solution) {
  const k = wallOps.length;
  const g = deepCopyGrid(grid);
  const state = createWallOpState(wallOps);

  let winCount = 0;
  const winningPerms = [];
  const currentPerm = [];

  /**
   * Recursive DFS. At each depth, try each unused op index.
   * @param {number} depth - current turn (0..k-1)
   * @param {number[]} mPos - current monster position
   * @returns {boolean} true if we should stop early (found >1 win)
   */
  function dfs(depth, mPos) {
    // All ops used without a win/loss during the final turn
    if (depth === k) {
      return false;
    }

    for (let opIdx = 0; opIdx < k; opIdx++) {
      // Skip already-used ops
      if (state.ops[opIdx].used) continue;

      // Prune: op is illegal in current state
      if (!isOpLegal(state.ops[opIdx], playerPos, mPos, trapPos, g)) continue;

      // Apply op
      applyWallOp(state, opIdx, g);
      currentPerm.push(opIdx);

      // Monster takes 1 BFS step
      const next = monsterStep(g, mPos, playerPos);

      let stop = false;

      if (next[0] === trapPos[0] && next[1] === trapPos[1]) {
        // Win — but only counts if all ops have been used OR this is the
        // last turn. Actually, per the original simulate: a win can happen
        // on any turn (monster reaches trap mid-sequence). Record it.
        // But remaining ops are unused — matches original simulate behavior
        // where we return "win" immediately.
        winCount++;
        winningPerms.push([...currentPerm]);
        if (winCount > 1) stop = true;
      } else if (next[0] === playerPos[0] && next[1] === playerPos[1]) {
        // Loss — monster caught player. Prune entire subtree.
      } else {
        // Continue to next depth
        stop = dfs(depth + 1, next);
      }

      // Undo op (backtrack)
      currentPerm.pop();
      undoWallOp(state, opIdx, g);

      if (stop) return true;
    }

    return false;
  }

  dfs(0, [...monsterPos]);

  const solutionWins =
    winningPerms.length === 1 &&
    winningPerms[0].length === solution.length &&
    winningPerms[0].every((v, i) => v === solution[i]);

  return {
    valid: winCount === 1 && solutionWins,
    winCount,
    winningPerms,
  };
}
