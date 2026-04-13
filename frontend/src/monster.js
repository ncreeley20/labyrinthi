/**
 * Monster BFS logic — direct port of chase.py.
 *
 * Deterministic tiebreak order: N, S, W, E.
 * All floor cells are walkable (including the trap — stepping on the trap
 * is how the player wins). Monster takes 1 BFS step per turn.
 */

const DIR_ORDER = [
  [-1, 0], // N
  [1, 0],  // S
  [0, -1], // W
  [0, 1],  // E
];

/**
 * Check if a cell is walkable floor for the monster.
 */
function isMonsterWalkable(grid, r, c) {
  if (r < 0 || r >= grid.length || c < 0 || c >= grid[0].length) return false;
  return grid[r][c] === ".";
}

/**
 * One BFS step from monster toward player.
 * Returns the next cell [r, c] the monster should move to.
 * If no path exists or monster is already on player, returns current pos.
 */
export function monsterStep(grid, monsterPos, playerPos) {
  const [mr, mc] = monsterPos;
  const [pr, pc] = playerPos;

  if (mr === pr && mc === pc) return [mr, mc];

  // BFS from monster to player
  const key = (r, c) => `${r},${c}`;
  const parent = new Map();
  parent.set(key(mr, mc), [mr, mc]);
  const queue = [[mr, mc]];
  let found = false;
  let head = 0;

  while (head < queue.length) {
    const [cr, cc] = queue[head++];
    if (cr === pr && cc === pc) {
      found = true;
      break;
    }
    for (const [dr, dc] of DIR_ORDER) {
      const nr = cr + dr;
      const nc = cc + dc;
      const nk = key(nr, nc);
      if (parent.has(nk)) continue;
      // Player's cell is always reachable as BFS target.
      if (nr === pr && nc === pc) {
        parent.set(nk, [cr, cc]);
        queue.push([nr, nc]);
        continue;
      }
      if (!isMonsterWalkable(grid, nr, nc)) continue;
      parent.set(nk, [cr, cc]);
      queue.push([nr, nc]);
    }
  }

  if (!found) return [mr, mc]; // no path — stall

  // Walk back from player to find first step
  let cur = [pr, pc];
  while (true) {
    const p = parent.get(key(cur[0], cur[1]));
    if (p[0] === mr && p[1] === mc) return cur;
    cur = p;
  }
}

/**
 * Full monster turn: 1 BFS step toward the player.
 * Returns { pos: [r, c], caught: boolean }.
 * Note: the "caught" flag here only reflects catching the player. Trap-win
 * detection happens in the caller, since the caller owns trapPos.
 */
export function monsterTurn(grid, monsterPos, playerPos) {
  const after = monsterStep(grid, monsterPos, playerPos);
  return {
    pos: after,
    caught: after[0] === playerPos[0] && after[1] === playerPos[1],
  };
}

/**
 * Find the shortest path from monster to player ignoring walls.
 * Returns an array of [r, c] cells from monster (exclusive) to player
 * (inclusive). Used for the wall-smash animation when the monster is stuck.
 */
export function pathThroughWalls(grid, monsterPos, playerPos) {
  const [mr, mc] = monsterPos;
  const [pr, pc] = playerPos;
  const rows = grid.length;
  const cols = grid[0].length;

  const key = (r, c) => `${r},${c}`;
  const parent = new Map();
  parent.set(key(mr, mc), null);
  const queue = [[mr, mc]];
  let found = false;
  let head = 0;

  while (head < queue.length) {
    const [cr, cc] = queue[head++];
    if (cr === pr && cc === pc) {
      found = true;
      break;
    }
    for (const [dr, dc] of DIR_ORDER) {
      const nr = cr + dr;
      const nc = cc + dc;
      if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
      const nk = key(nr, nc);
      if (parent.has(nk)) continue;
      parent.set(nk, [cr, cc]);
      queue.push([nr, nc]);
    }
  }

  if (!found) return []; // shouldn't happen on a valid grid

  // Reconstruct path from player back to monster (exclusive of monster)
  const path = [];
  let cur = [pr, pc];
  while (cur) {
    const p = parent.get(key(cur[0], cur[1]));
    if (p === null) break; // reached monster
    path.push(cur);
    cur = p;
  }
  path.reverse();
  return path;
}
