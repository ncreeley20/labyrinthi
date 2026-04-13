#!/usr/bin/env node

/**
 * Puzzle generator CLI.
 *
 * Usage:
 *   node generate.js [--size N] [--ops K] [--out PATH] [--attempts N] [--seed S]
 *
 * Generates a maze puzzle with K wall edits and a guaranteed unique solution.
 * Output is written to frontend/public/puzzles/ by default.
 */

import { writeFileSync, readdirSync, existsSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

import { generateMaze } from "./src/maze.js";
import { placeEntities } from "./src/placer.js";
import { generateOps } from "./src/ops-gen.js";
import { verify } from "./src/solver.js";
import { seededRng, deepCopyGrid, gridToStrings } from "./src/utils.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const PUZZLES_DIR = join(__dirname, "..", "frontend", "public", "puzzles");

// --- CLI arg parsing ---
function parseArgs(argv) {
  const args = {
    size: 13,
    ops: 2,
    out: null,
    time: 30,  // total time budget in seconds
    seed: null,
  };

  for (let i = 2; i < argv.length; i++) {
    switch (argv[i]) {
      case "--size":
        args.size = parseInt(argv[++i], 10);
        break;
      case "--ops":
        args.ops = parseInt(argv[++i], 10);
        break;
      case "--out":
        args.out = argv[++i];
        break;
      case "--time":
        args.time = parseInt(argv[++i], 10);
        break;
      case "--seed":
        args.seed = parseInt(argv[++i], 10);
        break;
      default:
        console.error(`Unknown argument: ${argv[i]}`);
        process.exit(1);
    }
  }

  return args;
}

function validateArgs(args) {
  if (args.size < 7 || args.size % 2 === 0) {
    console.error("Error: --size must be an odd integer >= 7");
    process.exit(1);
  }
  if (args.ops < 1) {
    console.error("Error: --ops must be at least 1");
    process.exit(1);
  }
  if (args.ops * 3 > args.size * 2) {
    console.warn(
      `Warning: --ops ${args.ops} may be too high for --size ${args.size}. ` +
        `Consider a larger maze or fewer ops.`
    );
  }
}

/** Find the next available puzzle number in the puzzles directory. */
function nextPuzzleNumber() {
  if (!existsSync(PUZZLES_DIR)) return 1;
  const files = readdirSync(PUZZLES_DIR);
  let max = 0;
  for (const f of files) {
    const m = f.match(/^puzzle_(\d+)\.json$/);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return max + 1;
}

function printGrid(grid) {
  for (const row of grid) {
    process.stderr.write(row.join("") + "\n");
  }
}

// --- Main ---
const args = parseArgs(process.argv);
validateArgs(args);

const seed = args.seed ?? Math.floor(Math.random() * 2 ** 32);
const rng = seededRng(seed);
const totalDeadline = Date.now() + args.time * 1000;

console.error(`Puzzle generator — size=${args.size}, ops=${args.ops}, seed=${seed}`);
console.error(`Time budget: ${args.time}s`);
console.error();

let generated = false;
let attempt = 0;
let placementFails = 0;
let opsFails = 0;
let verifyFails = 0;

while (Date.now() < totalDeadline) {
  attempt++;

  // 1. Generate maze
  const grid = generateMaze(args.size, rng);

  // 2. Place entities (time-budgeted internally)
  const placement = placeEntities(grid, args.size, args.ops, rng, 200);
  if (!placement) {
    placementFails++;
    continue;
  }

  const { playerPos, monsterPos } = placement;

  // 3. Generate wall ops (time-budgeted internally)
  const remaining = totalDeadline - Date.now();
  if (remaining <= 0) break;
  // Scale budget with k! — larger k needs more time per attempt since
  // we simulate all k! permutations per candidate op set
  const baseBudget = Math.min(args.ops <= 4 ? 2000 : 5000, remaining);
  const opsBudget = baseBudget;

  const opsResult = generateOps(
    deepCopyGrid(grid),
    playerPos,
    monsterPos,
    args.ops,
    rng,
    opsBudget
  );
  if (!opsResult) {
    opsFails++;
    continue;
  }

  const { ops, solution, trapPos } = opsResult;

  // Assign colors to swap ops
  const SWAP_COLORS = ["red", "blue", "green", "gold", "purple", "cyan", "orange", "pink", "lime", "slate"];
  let swapIdx = 0;
  for (const op of ops) {
    if (op.type === "swap") {
      op.color = SWAP_COLORS[swapIdx++ % SWAP_COLORS.length];
    }
  }

  // 4. Verify uniqueness
  const result = verify(grid, playerPos, monsterPos, trapPos, ops, solution);
  if (!result.valid) {
    verifyFails++;
    continue;
  }

  // Success!
  const elapsed = ((Date.now() - (totalDeadline - args.time * 1000)) / 1000).toFixed(1);
  console.error(`\nFound valid puzzle on attempt ${attempt} (${elapsed}s)!`);
  console.error(`  (${placementFails} placement fails, ${opsFails} ops fails, ${verifyFails} verify fails)`);
  console.error();
  printGrid(grid);
  console.error();
  console.error(`Player: [${playerPos}]`);
  console.error(`Monster: [${monsterPos}]`);
  console.error(`Trap: [${trapPos}]`);
  console.error();
  console.error(`Solution (ops in order):`);
  for (let i = 0; i < ops.length; i++) {
    const op = ops[i];
    const from = op.cells_from.map((c) => `[${c}]`).join(",");
    const to = op.cells_to.map((c) => `[${c}]`).join(",");
    const label = op.color ? `${op.type} (${op.color})` : op.type;
    console.error(`  Step ${i + 1}: ${label}  ${from} → ${to}`);
  }

  // Build puzzle JSON
  const puzzle = {
    maze: {
      size: args.size,
      grid: gridToStrings(grid),
    },
    player_start: playerPos,
    monster_start: monsterPos,
    trap: trapPos,
    wall_ops: ops,
    solution: solution,
  };

  // Write output
  const outPath =
    args.out ??
    join(PUZZLES_DIR, `puzzle_${String(nextPuzzleNumber()).padStart(3, "0")}.json`);
  writeFileSync(outPath, JSON.stringify(puzzle, null, 2) + "\n");
  console.error(`\nWritten to: ${outPath}`);

  generated = true;
  break;
}

if (!generated) {
  console.error(`\nFailed to generate a valid puzzle in ${args.time}s (${attempt} attempts).`);
  console.error(`  ${placementFails} placement fails, ${opsFails} ops fails, ${verifyFails} verify fails`);
  console.error("Try a larger maze size, fewer ops, a different seed, or more --time.");
  process.exit(1);
}
