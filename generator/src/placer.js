/**
 * Entity placement with distance constraints.
 *
 * Places player, monster, and trap on floor cells. The monster-player distance
 * is scaled to k (number of wall edits) so the game resolves within K rounds.
 *
 * The monster moves 1 BFS step per turn. With K edits, the monster takes K
 * steps total. Initial distance ≈ K so the monster arrives around the last turn.
 *
 * Uses a BFS distance map from the player to avoid per-pair BFS calls.
 */

import { allFloorCells, bfsDist, shuffle, pick } from "./utils.js";

const DIR_ORDER = [
  [-1, 0], [1, 0], [0, -1], [0, 1],
];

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
 * Reconstruct BFS path from distMap (source → target).
 * Returns set of "r,c" keys on the shortest path.
 */
function bfsPathSet(grid, distMap, from, to) {
  const [tr, tc] = to;
  const targetKey = `${tr},${tc}`;
  if (!distMap.has(targetKey)) return new Set();

  const pathSet = new Set();
  let cur = to;
  pathSet.add(`${cur[0]},${cur[1]}`);

  while (!(cur[0] === from[0] && cur[1] === from[1])) {
    const d = distMap.get(`${cur[0]},${cur[1]}`);
    for (const [dr, dc] of DIR_ORDER) {
      const nr = cur[0] + dr;
      const nc = cur[1] + dc;
      const key = `${nr},${nc}`;
      if (distMap.has(key) && distMap.get(key) === d - 1) {
        pathSet.add(key);
        cur = [nr, nc];
        break;
      }
    }
  }

  return pathSet;
}

/**
 * @param {string[][]} grid
 * @param {number} size
 * @param {number} k - number of wall edits
 * @param {Function} rng
 * @param {number} timeBudgetMs - max time to spend on placement
 * @returns {{ playerPos: number[], monsterPos: number[], trapPos: number[] } | null}
 */
export function placeEntities(grid, size, k, rng, timeBudgetMs = 500) {
  const floors = allFloorCells(grid);
  if (floors.length < 10) return null;

  const minDist = Math.max(k, 3);
  const maxDist = k + 4;
  const deadline = Date.now() + timeBudgetMs;

  for (let attempt = 0; attempt < 200; attempt++) {
    if (Date.now() > deadline) return null;

    const playerPos = pick(floors, rng);

    // Single BFS from player gives distances to all reachable cells
    const playerDistMap = bfsDistMap(grid, playerPos);

    // Find monster candidates within distance range
    const monsterCandidates = [];
    for (const cell of floors) {
      const d = playerDistMap.get(`${cell[0]},${cell[1]}`);
      if (d !== undefined && d >= minDist && d <= maxDist) {
        monsterCandidates.push(cell);
      }
    }
    if (monsterCandidates.length === 0) continue;

    const monsterPos = pick(monsterCandidates, rng);

    // Get monster's BFS path to player to avoid placing trap on it
    const monsterDistMap = bfsDistMap(grid, monsterPos);
    const pathSet = bfsPathSet(grid, monsterDistMap, monsterPos, playerPos);

    // Find trap candidates using precomputed distance maps
    const trapCandidates = [];
    for (const cell of floors) {
      const key = `${cell[0]},${cell[1]}`;
      if (cell[0] === playerPos[0] && cell[1] === playerPos[1]) continue;
      if (cell[0] === monsterPos[0] && cell[1] === monsterPos[1]) continue;
      if (pathSet.has(key)) continue;

      const distToPlayer = playerDistMap.get(key);
      if (distToPlayer === undefined || distToPlayer < 2) continue;

      const distToMonster = monsterDistMap.get(key);
      if (distToMonster === undefined) continue;

      trapCandidates.push(cell);
    }

    if (trapCandidates.length === 0) continue;

    const trapPos = pick(trapCandidates, rng);
    return { playerPos, monsterPos, trapPos };
  }

  return null;
}
