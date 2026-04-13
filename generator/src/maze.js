/**
 * Maze generation via randomized DFS (recursive backtracker) + loop creation.
 *
 * Produces an N x N grid where N is odd. "Cells" live at odd-odd positions,
 * walls between them at even positions. After carving, extra walls are removed
 * to add loops so that wall ops can meaningfully reroute the monster.
 */

import { shuffle } from "./utils.js";

const DIRS = [
  [-2, 0], // N
  [2, 0],  // S
  [0, -2], // W
  [0, 2],  // E
];

/**
 * Generate a maze of the given odd size.
 * @param {number} size - Odd integer ≥ 7
 * @param {Function} rng - seeded random function returning [0,1)
 * @returns {string[][]} 2D char grid
 */
export function generateMaze(size, rng) {
  // Fill with walls
  const grid = Array.from({ length: size }, () => Array(size).fill("#"));

  // Carve starting cell
  const startR = 1;
  const startC = 1;
  grid[startR][startC] = ".";

  // Iterative DFS backtracker
  const stack = [[startR, startC]];
  const visited = new Set();
  visited.add(`${startR},${startC}`);

  while (stack.length > 0) {
    const [cr, cc] = stack[stack.length - 1];

    // Collect unvisited neighbors (2 cells away)
    const neighbors = [];
    for (const [dr, dc] of DIRS) {
      const nr = cr + dr;
      const nc = cc + dc;
      if (nr > 0 && nr < size - 1 && nc > 0 && nc < size - 1) {
        if (!visited.has(`${nr},${nc}`)) {
          neighbors.push([nr, nc, dr, dc]);
        }
      }
    }

    if (neighbors.length === 0) {
      stack.pop();
      continue;
    }

    // Pick random neighbor
    shuffle(neighbors, rng);
    const [nr, nc, dr, dc] = neighbors[0];

    // Carve the wall between current and neighbor
    const wallR = cr + dr / 2;
    const wallC = cc + dc / 2;
    grid[wallR][wallC] = ".";
    grid[nr][nc] = ".";

    visited.add(`${nr},${nc}`);
    stack.push([nr, nc]);
  }

  // Add loops: remove some interior walls to create alternative paths.
  // Only remove walls that connect two existing floor cells.
  const candidates = [];
  for (let r = 1; r < size - 1; r++) {
    for (let c = 1; c < size - 1; c++) {
      if (grid[r][c] !== "#") continue;
      // Count adjacent floor cells
      let floorNeighbors = 0;
      const adjFloors = [];
      for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const ar = r + dr;
        const ac = c + dc;
        if (ar >= 0 && ar < size && ac >= 0 && ac < size && grid[ar][ac] === ".") {
          floorNeighbors++;
          adjFloors.push([ar, ac]);
        }
      }
      // Only remove walls adjacent to exactly 2 floor cells (connects two corridors)
      if (floorNeighbors === 2) {
        candidates.push([r, c]);
      }
    }
  }

  shuffle(candidates, rng);
  const toRemove = Math.floor(candidates.length * (0.15 + rng() * 0.10));
  for (let i = 0; i < toRemove; i++) {
    const [r, c] = candidates[i];
    grid[r][c] = ".";
  }

  return grid;
}
