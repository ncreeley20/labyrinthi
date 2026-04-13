/**
 * Wall operation state management.
 *
 * Tracks which wall ops have been used. Applies cell toggles to the grid
 * when an op is activated. One-shot: each op can be used once.
 *
 * Also tracks op legality: an op is illegal (blocked) while any entity —
 * player, monster, or trap — occupies one of its cells_from or cells_to.
 */

export function createWallOpState(wallOps) {
  return {
    ops: (wallOps || []).map((op) => ({
      type: op.type,
      cells_from: op.cells_from,
      cells_to: op.cells_to,
      color: op.color || null,
      used: false,
    })),
  };
}

/**
 * Is this op currently legal to activate?
 *
 * Legal iff:
 *   - unused
 *   - none of its cells_from ∪ cells_to contains the player, monster, or trap
 *   - cells_from are actually walls and cells_to are actually floors in the
 *     current grid state (prevents nonsensical ops after earlier edits changed
 *     the cells)
 */
export function isOpLegal(op, playerPos, monsterPos, trapPos, grid) {
  if (op.used) return false;
  const entities = [playerPos, monsterPos, trapPos];
  for (const cell of op.cells_from) {
    for (const e of entities) {
      if (cell[0] === e[0] && cell[1] === e[1]) return false;
    }
  }
  for (const cell of op.cells_to) {
    for (const e of entities) {
      if (cell[0] === e[0] && cell[1] === e[1]) return false;
    }
  }
  // If grid is provided, verify cells are in the expected state
  if (grid) {
    for (const [r, c] of op.cells_from) {
      if (grid[r][c] !== "#") return false;
    }
    for (const [r, c] of op.cells_to) {
      if (grid[r][c] !== ".") return false;
    }
  }
  return true;
}

/**
 * Returns a Set<number> of indices of ops that are currently legal.
 */
export function legalOpIndices(state, playerPos, monsterPos, trapPos, grid) {
  const out = new Set();
  for (let i = 0; i < state.ops.length; i++) {
    if (isOpLegal(state.ops[i], playerPos, monsterPos, trapPos, grid)) {
      out.add(i);
    }
  }
  return out;
}

/**
 * Check if a clicked cell activates a currently-legal wall op.
 * Returns the op index or -1.
 *
 * For slide/rotate: only cells_from (the wall being moved) is clickable.
 * For swap: both cells_from and cells_to are clickable, since a swap is
 * symmetric — the player can activate it from either side.
 *
 * Returns -1 if the cell hits an op that is blocked (used or obstructed
 * by an entity). Callers get silent no-ops for blocked clicks.
 */
export function findWallOpAt(state, cell, playerPos, monsterPos, trapPos, grid) {
  for (let i = 0; i < state.ops.length; i++) {
    const op = state.ops[i];
    if (!isOpLegal(op, playerPos, monsterPos, trapPos, grid)) continue;

    for (const [r, c] of op.cells_from) {
      if (r === cell[0] && c === cell[1]) return i;
    }
    if (op.type === "swap") {
      for (const [r, c] of op.cells_to) {
        if (r === cell[0] && c === cell[1]) return i;
      }
    }
  }
  return -1;
}

/**
 * Activate the wall op at the given index. Mutates the grid and marks it spent.
 * Returns the list of changed cells for rendering updates.
 */
export function applyWallOp(state, index, grid) {
  const op = state.ops[index];
  op.used = true;
  const changed = [];
  // cells_from: wall -> floor
  for (const [r, c] of op.cells_from) {
    grid[r][c] = ".";
    changed.push([r, c]);
  }
  // cells_to: floor -> wall
  for (const [r, c] of op.cells_to) {
    grid[r][c] = "#";
    changed.push([r, c]);
  }
  return changed;
}
