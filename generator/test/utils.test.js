import { test } from "node:test";
import assert from "node:assert/strict";
import { bfsDist, bfsPath, permutations, seededRng } from "../src/utils.js";

const toGrid = (rows) => rows.map((r) => [...r]);
const grid = toGrid(["#####", "#...#", "#.#.#", "#...#", "#####"]);

test("bfsDist finds shortest distance and handles same/unreachable cells", () => {
  assert.equal(bfsDist(grid, [1, 1], [3, 3]), 4);
  assert.equal(bfsDist(grid, [1, 1], [1, 1]), 0);
  const walled = toGrid(["#####", "#.#.#", "#####"]);
  assert.equal(bfsDist(walled, [1, 1], [1, 3]), -1);
});

test("bfsPath returns an inclusive, contiguous shortest path", () => {
  const path = bfsPath(grid, [1, 1], [3, 3]);
  // Inclusive of both endpoints: distance 4 => 5 cells.
  assert.equal(path.length, bfsDist(grid, [1, 1], [3, 3]) + 1);
  assert.deepEqual(path[0], [1, 1]);
  assert.deepEqual(path.at(-1), [3, 3]);
  for (let i = 1; i < path.length; i++) {
    const [r0, c0] = path[i - 1];
    const [r1, c1] = path[i];
    assert.equal(Math.abs(r0 - r1) + Math.abs(c0 - c1), 1);
  }
  const walled = toGrid(["#####", "#.#.#", "#####"]);
  assert.equal(bfsPath(walled, [1, 1], [1, 3]), null);
});

test("permutations yields all distinct orderings", () => {
  const perms = permutations([1, 2, 3]);
  assert.equal(perms.length, 6);
  assert.equal(new Set(perms.map((p) => p.join(","))).size, 6);
});

test("seededRng is deterministic and in [0, 1)", () => {
  const a = seededRng(42);
  const b = seededRng(42);
  for (let i = 0; i < 100; i++) {
    const x = a();
    assert.equal(x, b());
    assert.ok(x >= 0 && x < 1);
  }
});
