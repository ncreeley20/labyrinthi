/**
 * Simulation and uniqueness verification.
 *
 * Mirrors frontend game semantics: the player wins when the monster lands
 * on the trap during any op-application step OR during the auto-advance
 * phase that fires once no legal ops remain. A puzzle is valid only if
 * the sole winning strategy is the intended solution: all k ops applied
 * in claimed order, with the monster landing on the trap exactly on step k.
 */

import { monsterStep } from "../../frontend/src/monster.js";
import {
  createWallOpState,
  isOpLegal,
  applyWallOp,
} from "../../frontend/src/wallops.js";
import { deepCopyGrid } from "./utils.js";

function copyState(state) {
  return { ops: state.ops.map((op) => ({ ...op })) };
}

/**
 * Simulate the frontend auto-advance phase. Loop monsterStep with the
 * current grid until: trap hit (win), player hit (loss), two consecutive
 * stalls (loss — matches monsterSmash), or an iteration cap fires (loss).
 */
function simulateAutoAdvance(grid, monsterPos, playerPos, trapPos) {
  const cap = grid.length * grid.length;
  let mPos = monsterPos;
  let stallStreak = 0;

  for (let i = 0; i < cap; i++) {
    const next = monsterStep(grid, mPos, playerPos);
    if (next[0] === trapPos[0] && next[1] === trapPos[1]) return "win";
    if (next[0] === playerPos[0] && next[1] === playerPos[1]) return "loss";
    const stalled = next[0] === mPos[0] && next[1] === mPos[1];
    stallStreak = stalled ? stallStreak + 1 : 0;
    if (stallStreak >= 2) return "loss";
    mPos = next;
  }
  return "loss";
}

function sequencesEqual(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/**
 * Verify that a puzzle has exactly one winning strategy and that it
 * matches the intended solution.
 *
 * Walks the full game tree: at each state the player may choose any
 * legal unused op; when no legal ops remain, auto-advance runs. A win is
 * "intended" iff it is a mid-op trap hit on step k with op sequence equal
 * to `solution`. Anything else (wrong order, fewer ops, auto-advance win)
 * is an alternate solution and invalidates the puzzle.
 *
 * Aborts the search as soon as a non-intended win or a second win is
 * seen, so buggy puzzles reject fast.
 */
export function verify(grid, playerPos, monsterPos, trapPos, wallOps, solution) {
  const k = wallOps.length;
  const rootState = createWallOpState(wallOps);
  const rootGrid = deepCopyGrid(grid);

  const acc = { winCount: 0, intendedSeen: false, aborted: false };

  function onWin(path, winType) {
    acc.winCount++;
    const isIntended =
      winType === "mid-op" &&
      path.length === k &&
      sequencesEqual(path, solution);
    if (!isIntended || acc.winCount > 1) {
      acc.aborted = true;
      return;
    }
    acc.intendedSeen = true;
  }

  function dfs(g, state, mPos, path) {
    if (acc.aborted) return;

    const legalIndices = [];
    for (let i = 0; i < state.ops.length; i++) {
      if (isOpLegal(state.ops[i], playerPos, mPos, trapPos, g)) {
        legalIndices.push(i);
      }
    }

    if (legalIndices.length === 0) {
      const r = simulateAutoAdvance(g, mPos, playerPos, trapPos);
      if (r === "win") onWin(path, "auto-advance");
      return;
    }

    for (const i of legalIndices) {
      if (acc.aborted) return;
      const g2 = deepCopyGrid(g);
      const state2 = copyState(state);
      applyWallOp(state2, i, g2);
      const next = monsterStep(g2, mPos, playerPos);

      if (next[0] === playerPos[0] && next[1] === playerPos[1]) continue;

      if (next[0] === trapPos[0] && next[1] === trapPos[1]) {
        onWin([...path, i], "mid-op");
        continue;
      }

      dfs(g2, state2, next, [...path, i]);
    }
  }

  dfs(rootGrid, rootState, monsterPos, []);

  return {
    valid: acc.intendedSeen && !acc.aborted && acc.winCount === 1,
    winCount: acc.winCount,
  };
}
