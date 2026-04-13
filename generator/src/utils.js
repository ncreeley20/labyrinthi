/**
 * Utility functions for the puzzle generator.
 */

const DIR_ORDER = [
  [-1, 0], // N
  [1, 0],  // S
  [0, -1], // W
  [0, 1],  // E
];

/** Deep-clone a 2D char grid. */
export function deepCopyGrid(grid) {
  return grid.map((row) => [...row]);
}

/** Convert 2D char array back to string array for JSON output. */
export function gridToStrings(grid) {
  return grid.map((row) => row.join(""));
}

/** Collect all floor cells in the grid. */
export function allFloorCells(grid) {
  const cells = [];
  for (let r = 0; r < grid.length; r++) {
    for (let c = 0; c < grid[0].length; c++) {
      if (grid[r][c] === ".") cells.push([r, c]);
    }
  }
  return cells;
}

/** BFS shortest-path distance on floor cells. Returns -1 if unreachable. */
export function bfsDist(grid, from, to) {
  const [fr, fc] = from;
  const [tr, tc] = to;
  if (fr === tr && fc === tc) return 0;

  const rows = grid.length;
  const cols = grid[0].length;
  const visited = Array.from({ length: rows }, () => new Uint8Array(cols));
  visited[fr][fc] = 1;
  const queue = [[fr, fc, 0]];
  let head = 0;

  while (head < queue.length) {
    const [r, c, dist] = queue[head++];
    for (const [dr, dc] of DIR_ORDER) {
      const nr = r + dr;
      const nc = c + dc;
      if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
      if (visited[nr][nc]) continue;
      if (grid[nr][nc] !== ".") continue;
      if (nr === tr && nc === tc) return dist + 1;
      visited[nr][nc] = 1;
      queue.push([nr, nc, dist + 1]);
    }
  }
  return -1;
}

/** BFS full path from → to (inclusive). Returns null if unreachable. */
export function bfsPath(grid, from, to) {
  const [fr, fc] = from;
  const [tr, tc] = to;
  if (fr === tr && fc === tc) return [[fr, fc]];

  const rows = grid.length;
  const cols = grid[0].length;
  const key = (r, c) => r * cols + c;
  const parent = new Map();
  parent.set(key(fr, fc), null);
  const queue = [[fr, fc]];
  let head = 0;

  while (head < queue.length) {
    const [r, c] = queue[head++];
    for (const [dr, dc] of DIR_ORDER) {
      const nr = r + dr;
      const nc = c + dc;
      if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
      const nk = key(nr, nc);
      if (parent.has(nk)) continue;
      if (grid[nr][nc] !== "." && !(nr === tr && nc === tc)) continue;
      parent.set(nk, [r, c]);
      if (nr === tr && nc === tc) {
        // Reconstruct path
        const path = [[tr, tc]];
        let cur = [r, c];
        while (cur) {
          path.push(cur);
          cur = parent.get(key(cur[0], cur[1]));
        }
        path.reverse();
        return path;
      }
      queue.push([nr, nc]);
    }
  }
  return null;
}

/** Generate all permutations of an array. */
export function permutations(arr) {
  if (arr.length <= 1) return [arr.slice()];
  const result = [];
  for (let i = 0; i < arr.length; i++) {
    const rest = [...arr.slice(0, i), ...arr.slice(i + 1)];
    for (const perm of permutations(rest)) {
      result.push([arr[i], ...perm]);
    }
  }
  return result;
}

/**
 * Seeded PRNG (mulberry32).
 * Returns a function that produces floats in [0, 1).
 */
export function seededRng(seed) {
  let s = seed | 0;
  return function () {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fisher-Yates shuffle in place using the provided rng. */
export function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** Pick a random element from an array. */
export function pick(arr, rng) {
  return arr[Math.floor(rng() * arr.length)];
}

/** Random integer in [min, max] inclusive. */
export function randInt(min, max, rng) {
  return min + Math.floor(rng() * (max - min + 1));
}
