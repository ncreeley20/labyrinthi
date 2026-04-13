# Trap Puzzle Frontend Rework — Design

**Date:** 2026-04-11
**Status:** Approved, ready for implementation plan
**Scope:** Frontend only (`frontend/src/*`, `frontend/public/puzzles/*.json`, `frontend/README.md`)

## Motivation

The current game is an escape puzzle: the player moves through a maze toward an
exit while a monster chases via BFS, using one-shot wall ops (slide / rotate /
swap) to reshape the maze. The rework reframes the puzzle around the wall-op
mechanic itself:

- The player no longer moves. The player's only action is editing walls.
- The goal is to **lure the monster into a trap** by applying wall ops in the
  correct order.
- Each puzzle has a specific sequence of ops that leads the monster into the
  trap; any other sequence ends in the monster catching the player.

The wall-op primitives (slide, rotate, swap) and the monster's 2-step BFS
chase are unchanged. Only the framing, win/loss conditions, and a few schema
fields change.

## Goals

1. Replace the escape objective with a trap objective.
2. Remove all player movement; the player is a fixed target on the board.
3. Make the grid side length dynamic (read from puzzle JSON, not hardcoded).
4. Block wall ops whose affected cells contain the player, monster, or trap.
5. Rename `exit → trap` in the schema and flip the BFS semantic: trap is now
   **walkable** for the monster, and stepping on it ends the game as a win.
6. Light refactor: extract rendering into `render.js`; move op-legality into
   `wallops.js`.

## Non-goals

- No changes to the puzzle generator or solver.
- No changes to the wall-op primitives themselves (slide/rotate/swap rules are
  identical).
- No new op types.
- No multi-trap support.
- No "pass turn" action — every turn is a wall edit.
- No configurable puzzle filename (still hardcoded to `puzzle_002.json`).
- No test harness (verification is manual via `npm run dev`).
- No support for non-square or non-rectangular grids. The grid is always a
  square whose side length is specified by `maze.size`.

## Game rules (after rework)

1. Each puzzle specifies a square grid, a fixed player position, a monster
   starting position, a trap position, and a list of one-shot wall ops.
2. The player's only input is a left-click on a wall-op overlay icon.
3. Each turn consists of: player activates one wall op → monster takes 2 BFS
   steps toward the player (repathing between steps).
4. A wall op is **legal** only if:
   - It has not already been used, AND
   - None of its `cells_from` cells contain the player, monster, or trap, AND
   - None of its `cells_to` cells contain the player, monster, or trap.
5. Win: the monster steps onto the trap cell.
6. Loss: the monster steps onto the player cell.
7. If the player has zero legal wall ops on their turn, the monster
   auto-advances (takes full turns on an interval) until it either wins or
   loses. Input is locked during auto-advance. The generator is responsible
   for ensuring well-designed puzzles never hit this state except as the
   decisive final move.
8. The monster's BFS treats the trap cell as walkable floor. The player's
   cell is also walkable as a BFS target (same as current code).
9. If the monster stalls (BFS returns its own cell) twice in a row during
   auto-advance, the game ends in a loss with a "puzzle unsolvable from this
   state" message, to prevent infinite loops on a bad op sequence.

## Schema — `puzzle.json`

```json
{
  "maze": {
    "size": 13,
    "grid": [
      "#############",
      "#...........#",
      "..."
    ]
  },
  "player_start":  [11, 1],
  "monster_start": [3, 11],
  "trap":          [0, 11],
  "wall_ops": [
    { "type": "slide",  "cells_from": [[6, 5]], "cells_to": [[7, 5]] },
    { "type": "rotate", "cells_from": [[6, 7]], "cells_to": [[7, 6]] },
    { "type": "swap",   "cells_from": [[3, 3]], "cells_to": [[5, 5]] }
  ],
  "solution": []
}
```

### Changes vs. current schema

- `exit` renamed to `trap`. Same `[row, col]` shape. Single cell only.
- `maze.size` is still required. Grid is still square. The frontend reads
  `size` dynamically instead of assuming 13.
- `wall_ops` entries are **unchanged**: same `type` / `cells_from` / `cells_to`
  triple, same one-shot activation semantics.
- `solution` is still carried through and still purely informational.

### Loader validation

`puzzle.js` throws a clear error on any of these conditions:

- `grid.length !== size`.
- Any row's length `!== size`.
- `player_start`, `monster_start`, or `trap` missing.
- `player_start`, `monster_start`, or `trap` pointing at a `#` (wall) cell.
- Any `cells_from` or `cells_to` coordinate out of bounds.

The existing sample file `public/puzzles/puzzle_002.json` will be re-authored
to the new schema (rename `exit` → `trap`, ensure trap is reachable).

## Module layout

```
src/
├── main.js        (thin: boot, input, game loop, state, render delegation)
├── puzzle.js      (fetch + load, schema validation, exit→trap rename)
├── wallops.js     (op state, legality check, application)
├── monster.js     (BFS — trap now walkable, exit semantic removed)
├── render.js      (NEW: tile/entity draws, overlay markers, HUD, resizing)
└── tiles.js       (tileset + icons + new trap sprite name)
```

### `render.js` (new)

Owns everything that touches KaPlay draw calls except input.

- `initRender(k, puzzle, state) → handle` — builds the initial tile grid,
  entity sprites, overlay markers, HUD. Returns a handle with references to
  sprite objects so later updates can mutate them.
- `updateTile(handle, r, c)` — redraws a single cell after a wall op.
- `moveEntity(handle, which, r, c)` — repositions player or monster sprite.
  (`which` is `"player"` or `"monster"`.)
- `refreshOverlays(handle, legalIndices)` — given a `Set<number>` of
  currently-legal op indices, mutates the `.opacity` of existing overlay
  objects in place (no destroy/recreate): legal ops restored to `0.85`
  (backdrop) and `1.0` (icon), blocked ops dimmed to `0.3`. `main.js`
  computes `legalIndices` via `legalOpIndices(...)` before calling.
- `setHud(handle, msg)` — writes HUD text.
- `clearAll(handle)` — destroys tiles, entities, markers, and HUD on
  restart.

`main.js` will hold no KaPlay draw calls after the refactor; it only calls
into `render.js`.

### `wallops.js` (extended)

New and updated exports:

- `isOpLegal(op, grid, playerPos, monsterPos, trapPos) → boolean` — returns
  `true` if the op is unused AND none of its `cells_from ∪ cells_to` contains
  the player, monster, or trap.
- `legalOpIndices(state, grid, playerPos, monsterPos, trapPos) → number[]` —
  returns the indices of all currently-legal ops. Used by `main.js` to
  detect zero-legal-ops dead-ends and by the overlay refresh to compute the
  blocked set.
- `findWallOpAt(state, cell, grid, playerPos, monsterPos, trapPos) → number` —
  gains the legality pre-check. Returns `-1` on a click that would hit a
  blocked op (no turn consumed). Non-op cells still return `-1`.
- `applyWallOp(state, index, grid) → changedCells[]` — unchanged.
- `createWallOpState(wallOps) → state` — unchanged.

### `monster.js` (semantics flipped)

- `isMonsterWalkable(grid, r, c)` — simplified to a bounds + floor check.
  The trap is walkable like any other floor cell, so no special trap-cell
  branch remains. The `exitPos` parameter is dropped entirely.
- `monsterStep(grid, monsterPos, playerPos)` — `exitPos` parameter dropped.
  Tie-break order N/S/W/E unchanged. BFS target behavior unchanged (player
  cell is walkable as a target).
- `monsterTurn(grid, monsterPos, playerPos)` — `exitPos` parameter dropped.
  2-step-per-turn behavior unchanged.
- The exit-is-impassable branch in the old code is deleted entirely.

### `tiles.js`

- Add `trap` to the `TILES` map. Initial index is set to the old `exit`
  value (`2`) as a reasonable default; the user can rewire by editing
  `TILES.trap` the same way other tiles are rewired. The logical name
  `"trap"` is used by `render.js`.
- The `exit` entry in `TILES` is removed.
- `iconForOp`, `slideDirection`, `buildAtlas`, `spriteOf`, `ICONS`,
  `ICON_COLORS` are unchanged.

### `main.js` (slimmed)

- Holds game state: `grid, playerPos, monsterPos, trapPos, wallOpState,
  turnCount, gameOver, inputLocked`.
- Holds a `renderHandle` returned by `initRender`.
- Orchestrates the game loop: `initGame`, `doWallOpClick`, `doMonsterTurn`,
  `applyMonsterStep`, `restart`.
- Input: only left-click and `R`. Arrow-key handlers are **removed entirely**.
- No KaPlay draw calls remain in this file.
- Target size: under 200 lines.

## Game loop & turn flow

### Game state (held in `main.js`)

```js
{ grid, playerPos, monsterPos, trapPos, wallOpState,
  turnCount, gameOver, inputLocked }
```

### Turn sequence

1. **Boot.** `fetchPuzzle()` → `initGame()`:
   - `loadPuzzle()` hydrates state including `trapPos`.
   - `initRender()` draws tiles, player, monster, trap, overlay markers.
   - `refreshOverlays(...)` runs once with the initial blocked set.
   - HUD: `"Turn: 0 | Click a wall op | R: restart"`.

2. **Waiting for player click.** `inputLocked = false`, `gameOver = false`.
   - `onMousePress` → `screenToGrid` → `doWallOpClick(cell)`.
   - `doWallOpClick` calls `findWallOpAt(...)`. A non-op cell or an illegal
     (blocked/used) op returns `-1` — no turn cost, no side effects.
   - If legal: `applyWallOp` mutates grid, `render.updateTile` for each
     changed cell, overlay for that op is destroyed, `turnCount++`, then
     `doMonsterTurn()`.

3. **Monster turn.** `inputLocked = true`.
   - Step 1: `monsterStep(grid, monsterPos, playerPos)`. Apply,
     `render.moveEntity(...)`. Check outcomes (win/loss, see below).
   - Step 2 (after `MONSTER_STEP_DELAY`): same procedure.
   - After step 2 resolves without ending the game: `refreshOverlays(...)`
     (monster moved — op legality may have changed), HUD update,
     `inputLocked = false`.

4. **After-monster legality gate.** After step 2 and overlay refresh, call
   `legalOpIndices(...)`. If it's empty and the game isn't already over,
   enter **auto-advance**: the monster keeps taking full turns on
   `MONSTER_STEP_DELAY` intervals until it either wins (steps on trap) or
   loses (catches player). HUD: `"No legal moves — monster advancing…"`.
   Input stays locked the whole time.

5. **Restart.** `R` key → `render.clearAll()` → `initGame()`. State fully
   rebuilt from the cached puzzle JSON.

### Key invariants

- `inputLocked` is the single gate for all click/key handlers. It is `false`
  only when it's the player's turn and the game isn't over.
- The player's position never changes after `initGame()`. Monster BFS target
  is therefore constant; only the grid changes.
- `refreshOverlays` is called at exactly two moments: after every
  `applyWallOp` (own op destroyed, others may newly block/unblock because
  the grid changed), and after every monster step (monster moved, so
  overlap with op cells may have changed).

## Win / loss resolution

Checked after every monster step (both step 1 and step 2 of a normal turn,
and every step during auto-advance), in this order:

1. **Win first.** If monster's new cell equals `trapPos`:
   `gameOver = true`, HUD: `"Monster trapped in N turns! Press R to restart."`,
   stop.
2. **Loss.** If monster's new cell equals `playerPos`:
   `gameOver = true`, HUD: `"CAUGHT on turn N! Press R to restart."`, stop.
3. Otherwise continue.

Win takes priority over loss for ordering clarity (the two cells are
distinct, so simultaneous resolution is impossible in practice).

## Edge cases

- **Monster stall during auto-advance.** If `monsterStep` returns the
  monster's current cell twice in a row during auto-advance (no path to
  player and no trap adjacency), end the game in a loss with HUD
  `"Monster stuck — puzzle unsolvable from this state. Press R."`. Prevents
  infinite loops.
- **Blocked click.** A click on a dim (blocked) overlay hits `findWallOpAt`
  which returns `-1` because of the legality pre-check. No turn consumed,
  no feedback beyond the visual dimming.
- **Non-op click.** Also returns `-1`. Same no-op path.
- **Op with cells outside the grid.** Rejected at load time (`puzzle.js`
  throws).
- **Puzzle with zero wall ops.** Legal. `legalOpIndices` returns `[]`
  immediately, so the game enters auto-advance on the first turn.

## Rendering details

- **Trap sprite.** New `TILES.trap` entry. `render.js` draws the trap tile
  at `trapPos` like the old exit tile (sits on top of floor, always visible
  even if `grid[r][c] === "."`).
- **Z-order.** Floor/wall tiles at default. Trap at `z = 15` (below
  entities). Player and monster at `z = 20`. Overlay backdrop at `z = 10`,
  overlay icon at `z = 11`.
- **Dimming.** Blocked overlays: `opacity = 0.3` on both backdrop and icon.
  Legal overlays: `0.85` (backdrop) and `1.0` (icon). `refreshOverlays`
  mutates existing objects' `.opacity` in place to avoid flicker.
- **Dynamic canvas size.** The canvas needs to be `size * TILE_SIZE` wide
  and `size * TILE_SIZE + HUD_HEIGHT` tall. KaPlay's `kaplay()` call must
  know this at init time. The implementation will **initialize KaPlay
  inside the puzzle-loaded callback**, after `fetchPuzzle()` resolves and
  the size is known. This is cleaner than resizing after the fact and
  avoids KaPlay-version-specific resize APIs.
- **Consequence of deferred KaPlay init.** Sprite loading
  (`loadSpriteAtlas` + the `ICONS` `loadSprite` loop) and input handler
  wiring (`k.onKeyPress`, `k.onMousePress`) must also move from module
  top-level into the post-`fetchPuzzle` setup path, since they all depend
  on the `k` instance. The new boot order is: `fetchPuzzle()` →
  create `k` sized from `puzzle.size` → load sprites → wire input →
  `initGame()`.

## Error handling

- `puzzle.js` throws on schema mismatch; errors are displayed in the page
  body as plain text (same as current code's implicit failure mode, just
  made explicit).
- No silent fallbacks. A malformed puzzle file should fail loudly.

## Testing & verification

No test harness exists. Verification is manual via `npm run dev`:

- **Smoke test.** Load re-authored `puzzle_002.json`, confirm grid renders,
  player/monster/trap visible, overlay icons visible.
- **Turn flow.** Click a legal op → wall changes, monster takes 2 steps,
  HUD turn counter increments, input relocks correctly.
- **Legality.** Author a puzzle where the monster's path crosses an op's
  `cells_from` → confirm overlay dims when monster is on it, re-lights when
  it moves. Clicks on dim overlay do nothing.
- **Win.** Author a puzzle where the monster's shortest path runs through
  the trap → confirm win message.
- **Loss.** Puzzle with no ops → confirm monster reaches player → loss.
- **Auto-advance.** Puzzle where all ops become unreachable mid-game →
  confirm monster auto-advances and ends the game.
- **Dynamic size.** Small puzzle (`size: 7`) and large one (`size: 17`) →
  confirm canvas resizes correctly.

## README updates

`frontend/README.md` needs to reflect the new rules. Sections to update:

- Opening paragraph (escape → lure-into-trap framing).
- Controls table (remove arrow keys).
- Schema section (`exit` → `trap`, note that grid size is now dynamic).
- Monster behavior (remove "exit is impassable", note "trap is walkable").
- Game loop summary (reflect new win/loss conditions, auto-advance
  fallback).
- Invariants for puzzle files (drop exit-related invariants, add the
  player/monster/trap must not overlap any op cell invariant).
