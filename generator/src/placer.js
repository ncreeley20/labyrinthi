/**
 * Entity placement with distance constraints.
 *
 * Places player and monster on floor cells. The monster-player distance
 * is scaled to k (number of wall edits) so the game resolves within K rounds.
 *
 * The monster moves 1 BFS step per turn. With K edits, the monster takes K
 * steps total. Initial distance ≈ K so the monster arrives around the last turn.
 *
 * The trap is NOT placed here — it's derived later by simulating wall ops
 * and observing where the monster ends up.
 */

import { allFloorCells, pick } from "./utils.js";

const DIR_ORDER = [
  [-1, 0], [1, 0], [0, -1], [0, 1],
];

/**
 * Soft center bias: cells closer to the maze center get exponentially
 * higher weight, but edge cells keep a nonzero chance so variety is
 * preserved. Falloff is 1 / (1 + euclidean_dist_from_center)^2.
 */
function centerWeight(cell, size) {
  const center = (size - 1) / 2;
  const dr = cell[0] - center;
  const dc = cell[1] - center;
  const d = Math.sqrt(dr * dr + dc * dc);
  return 1 / ((1 + d) * (1 + d));
}

function pickWeighted(arr, weights, rng) {
  let total = 0;
  for (const w of weights) total += w;
  let t = rng() * total;
  for (let i = 0; i < arr.length; i++) {
    t -= weights[i];
    if (t <= 0) return arr[i];
  }
  return arr[arr.length - 1];
}

/**
 * Compute BFS distance from a source to every reachable floor cell.
 * Returns a Map<"r,c", distance>.
 */
function bfsDistMap(grid, from) {
  const [fr, fc] = from;
  const rows = grid.length;
  const cols = grid[0].length;
  const dist = new Map();
  dist.set(`${fr},${fc}`, 0);
  const queue = [[fr, fc]];
  let head = 0;

  while (head < queue.length) {
    const [r, c] = queue[head++];
    const d = dist.get(`${r},${c}`);
    for (const [dr, dc] of DIR_ORDER) {
      const nr = r + dr;
      const nc = c + dc;
      if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
      if (grid[nr][nc] !== ".") continue;
      const key = `${nr},${nc}`;
      if (dist.has(key)) continue;
      dist.set(key, d + 1);
      queue.push([nr, nc]);
    }
  }

  return dist;
}

/**
 * @param {string[][]} grid
 * @param {number} size
 * @param {number} k - number of wall edits
 * @param {Function} rng
 * @param {number} timeBudgetMs - max time to spend on placement
 * @returns {{ playerPos: number[], monsterPos: number[] } | null}
 */
export function placeEntities(grid, size, k, rng, timeBudgetMs = 500) {
  const floors = allFloorCells(grid);
  if (floors.length < 10) return null;

  const minDist = Math.max(k, 3);
  const maxDist = k + 4;
  const deadline = Date.now() + timeBudgetMs;

  // Precompute center weights for all floor cells (player pool).
  const floorWeights = floors.map((cell) => centerWeight(cell, size));

  for (let attempt = 0; attempt < 200; attempt++) {
    if (Date.now() > deadline) return null;

    const playerPos = pickWeighted(floors, floorWeights, rng);

    // Single BFS from player gives distances to all reachable cells
    const playerDistMap = bfsDistMap(grid, playerPos);

    // Find monster candidates within distance range
    const monsterCandidates = [];
    const monsterWeights = [];
    for (const cell of floors) {
      const d = playerDistMap.get(`${cell[0]},${cell[1]}`);
      if (d !== undefined && d >= minDist && d <= maxDist) {
        monsterCandidates.push(cell);
        monsterWeights.push(centerWeight(cell, size));
      }
    }
    if (monsterCandidates.length === 0) continue;

    const monsterPos = pickWeighted(monsterCandidates, monsterWeights, rng);
    return { playerPos, monsterPos };
  }

  return null;
}
