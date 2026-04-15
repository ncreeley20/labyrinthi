/**
 * Simulation and uniqueness verification.
 *
 * Simulates the full game for a given wall-op ordering and checks that
 * exactly one permutation of the ops leads to a win (monster hits trap).
 */

import { monsterStep } from "../../frontend/src/monster.js";
import {
  createWallOpState,
  isOpLegal,
  applyWallOp,
} from "../../frontend/src/wallops.js";
import { deepCopyGrid, permutations } from "./utils.js";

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
    const hitTrap = next[0] === trapPos[0] && next[1] === trapPos[1];
    const hitPlayer = next[0] === playerPos[0] && next[1] === playerPos[1];

    if (hitPlayer) return "loss";

    // Uniqueness rule: the player must use ALL k ops. Hitting the trap
    // before the final op wastes ops, so it does not count as a solution.
    if (turn === k - 1) {
      return hitTrap ? "win" : "loss";
    }
    if (hitTrap) return "loss";

    mPos = next;
  }

  return "loss";
}

/**
 * Verify that a puzzle has a unique solution.
 *
 * Tries all k! permutations. Exactly one must produce "win", and it must
 * match the claimed solution.
 *
 * @returns {{ valid: boolean, winCount: number, winningPerms: number[][] }}
 */
export function verify(grid, playerPos, monsterPos, trapPos, wallOps, solution) {
  const k = wallOps.length;
  const indices = Array.from({ length: k }, (_, i) => i);
  const allPerms = permutations(indices);

  let winCount = 0;
  const winningPerms = [];

  for (const perm of allPerms) {
    const result = simulate(grid, playerPos, monsterPos, trapPos, wallOps, perm);
    if (result === "win") {
      winCount++;
      winningPerms.push(perm);
    }
  }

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
