# Puzzle Hunt — Generator

Node CLI that generates trap-lure maze puzzles with a **provably unique
solution**. Output is a JSON file in the schema the frontend consumes (see
[../frontend/README.md](../frontend/README.md#puzzlejson-schema)), written by
default into [../frontend/public/puzzles/](../frontend/public/puzzles/).

## Usage

```bash
cd generator
node generate.js [--size N] [--ops K] [--time S] [--seed S] [--out PATH]
```

| Flag        | Default | Meaning                                                  |
|-------------|---------|----------------------------------------------------------|
| `--size N`  | 13      | Odd integer ≥ 7. Side length of the square maze.         |
| `--ops K`   | 2       | Number of wall operations the puzzle contains.           |
| `--time S`  | 30      | Total time budget in seconds before giving up.           |
| `--seed S`  | random  | PRNG seed (mulberry32). Same seed → same output.         |
| `--out P`   | auto    | Explicit output path. Default auto-numbers `puzzle_NNN.json`. |

The auto-numbering scans the puzzles directory and picks `max + 1`, padded to
three digits.

## What it produces

A JSON file in the schema documented by the frontend. The notable fields:

- `maze.grid` — the carved maze (DFS backtracker + a few extra loops).
- `player_start`, `monster_start`, `trap` — entity positions.
- `wall_ops` — the `K` one-shot edits the player can trigger. Order in the
  array **is** the unique solution order.
- `solution` — explicit `[0, 1, ..., K-1]`, kept for clarity / external
  tooling.

## Pipeline

The generator is a retry loop over four phases, each time-budgeted. If a
phase fails, the loop bumps a counter and starts over until the overall
deadline expires. The four phases live in `src/`:

```
generate.js
   │
   ├── src/maze.js       (1) carve a maze
   ├── src/placer.js     (2) place player + monster
   ├── src/ops-gen.js    (3) pick K ops + derive trap
   └── src/solver.js     (4) verify uniqueness against full game tree
```

### 1. Maze — [src/maze.js](src/maze.js)

Randomized iterative DFS ("recursive backtracker") on the odd-odd cell
lattice. Cells live at odd coordinates; walls between them at even ones.
Carving alone produces a perfect maze (one path between any two cells), which
is *too* rigid — wall ops have nothing useful to reroute. So a second pass
removes a fraction of interior walls whose neighbors are exactly two floor
cells, introducing loops. The fraction is `0.15 + rng() * 0.10` of qualifying
walls.

### 2. Entity placement — [src/placer.js](src/placer.js)

Picks `player_start` and `monster_start` on floor cells subject to:

- **Center bias.** Both positions are weighted by `1 / (1 + d)²` where `d` is
  Euclidean distance from maze center. Edges keep nonzero probability, the
  middle gets most of the mass.
- **BFS distance window.** Monster must be `K ≤ d ≤ K + 4` BFS steps from
  the player. The monster takes one BFS step per turn during solving (see
  the note below), so this window keeps the chase tense without making it
  trivial or impossible.

The trap is **not** placed here — see step 3.

### 3. Wall-op selection + trap derivation — [src/ops-gen.js](src/ops-gen.js)

This is the heart of the generator. Approach: pick ops first, *derive* the
trap from where the monster ends up.

1. **Enumerate** every legal single-cell wall op on the current grid:
   `slide`, `rotate`, `swap`. (Rotates require a pivot wall shared by source
   and destination so the move is actually a rotation, not a diagonal
   teleport.)
2. **Pick K ops** with type-normalized probability — each of the three op
   types has equal chance of being chosen, so a single op type can't
   dominate. Within a type, weight ops by `1 / (1 + d)²` where `d` is the
   Manhattan distance from the op's cells to the monster→player BFS path.
   Ops near the chase corridor matter more than ops in dead corners.
3. **Reject overlapping op sets.** Any two ops that touch a shared cell
   (`cells_from`, `cells_to`, or a rotate's pivot) are skipped — the ordering
   would interact in ways that break uniqueness analysis.
4. **Simulate all K! orderings without a trap.** For each ordering, apply the
   ops in sequence; after each op the monster takes one BFS step. Record
   where the monster ends up after step K. Group orderings by final cell.
5. **Find singletons.** A final cell reached by exactly **one** of the K!
   orderings is a *candidate trap*: placing the trap there means that one
   ordering wins by landing the monster on it. Cells reached by multiple
   orderings are rejected — they'd give the puzzle multiple solutions just
   from "reach the cell at step K". Cells touched by any op's footprint are
   also rejected.
6. **Pick a candidate, verify against the full game tree.** A singleton at
   step K is necessary but not sufficient — another ordering could land the
   monster on that cell at step `< K`, or the auto-advance phase could win
   without any ops. So we run the real verifier (step 4 below) before
   accepting.

The monster used in simulation is imported directly from
[../frontend/src/monster.js](../frontend/src/monster.js) so generator and
runtime can't disagree about chase semantics. Same for wall-op application
([../frontend/src/wallops.js](../frontend/src/wallops.js)).

> **Note on monster speed.** The frontend takes **two** BFS steps per player
> turn. The generator simulates **one** per turn. The solver is consistent
> with itself, so the puzzles it produces are well-formed under its model —
> but tuning the placement distance window and op-count assumes one-step
> chase math.

### 4. Uniqueness verification — [src/solver.js](src/solver.js)

Walks the full game tree depth-first. At every node:

- Enumerate every op that's still legal (not consumed, no overlap with
  player / monster / trap right now).
- For each, apply it, advance the monster one BFS step, recurse.
- If no legal ops remain, run **auto-advance**: monster keeps stepping until
  it hits trap (win), player (loss), or stalls twice (loss).
- Any mid-op step that lands the monster on the trap counts as a win at that
  point in the search.

A puzzle is **valid** iff:

1. Exactly **one** win exists in the whole tree.
2. That win is a **mid-op** trap hit on step **K** with op sequence equal to
   the claimed `solution`.

So a puzzle is rejected if: the claimed solution doesn't work; a wrong
ordering also wins; auto-advance wins without the player doing anything; or
the monster catches the player on every branch. Search aborts as soon as a
non-intended win is seen, so rejections are fast.

## Determinism

All randomness flows through a single mulberry32 PRNG seeded from `--seed`
(or `Math.random()` if not given). Re-running with the same seed reproduces
the same puzzle exactly. The seed is printed on stderr at startup.

## Tuning notes

- `--ops` scales the solver's work as **K!** (every permutation is
  simulated). Past `K = 6` or so the candidate-set rejection loop dominates
  and the `--time` budget needs to grow noticeably.
- Larger `--size` makes placement and op-enumeration cheaper-per-attempt but
  uniqueness harder, since there are more candidate trap cells reachable by
  multiple orderings.
- The CLI warns when `ops * 3 > size * 2` — past that ratio, fitting K
  non-overlapping ops on the map becomes the bottleneck.

## Testing

```bash
cd generator
npm test
```

Runs the unit tests in `test/` with Node's built-in test runner (`node:test`),
no dependencies required.

## Project layout

```
generator/
├── generate.js          # CLI entry, retry loop, output formatting
├── package.json
├── src/
│   ├── maze.js          # DFS maze + loop introduction
│   ├── placer.js        # weighted player/monster placement
│   ├── ops-gen.js       # enumerate ops, derive trap, screen candidates
│   ├── solver.js        # full game-tree uniqueness verifier
│   └── utils.js         # seeded RNG, BFS, permutations, shuffle, etc.
└── test/
    └── utils.test.js    # node:test unit tests for src/utils.js
```
