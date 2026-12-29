# Puzzle Hunt — Frontend

KaPlay + Vite web client for the trap-lure puzzle. The player is stationary
and must **lure the monster into a trap** by clicking walls to trigger
**one-shot wall operations** (slide / rotate / swap) that reshape the maze.
The monster chases the player by BFS, taking two steps per player turn.
Clever use of ops — in the right order — guides the monster across the
trap. The wrong order gets you caught.

This folder is self-contained: it consumes pre-generated puzzle JSON files
placed in [public/puzzles/](public/puzzles/). No runtime dependency on the
puzzle generator — generate puzzles elsewhere, drop the JSON files in.

## Running

```bash
npm install
npm run dev     # vite dev server
npm run build   # production bundle → dist/
```

## Controls

| Input              | Action                                   |
|--------------------|------------------------------------------|
| Left-click a wall  | Trigger the wall-op on that cell         |
| `R`                | Restart the current puzzle               |

Each wall-op click counts as a turn; the monster then takes 2 BFS steps.
Clicking a non-interactable cell (or a currently-blocked op, shown dimmed)
is a silent no-op — no turn cost. The player does not move. Wall ops work
at any distance.

A wall op is **blocked** (dim overlay, click disabled) while the player,
monster, or trap is standing on any of its affected cells. Ops become
re-enabled automatically once the monster moves off.

## Project layout

```
frontend/
├── index.html
├── package.json
├── vite.config.js
├── public/
│   ├── puzzles/            # drop puzzle_NNN.json files here
│   └── sprites/
│       ├── tileset.png     # 12×11 grid of 16px tiles, 1px spacing
│       └── icons/          # wall-op indicator PNGs
└── src/
    ├── main.js             # boot, game loop, state, input
    ├── puzzle.js           # fetches + parses + validates puzzle JSON
    ├── wallops.js          # wall-op state, legality, activation
    ├── monster.js          # BFS chase logic
    ├── render.js           # KaPlay draw calls, overlays, HUD
    └── tiles.js            # tilesheet atlas + sprite name mapping
```

## puzzle.json schema

Puzzle files live in [public/puzzles/](public/puzzles/) and are fetched by
[src/puzzle.js](src/puzzle.js). The current loader hardcodes the filename
`puzzle_002.json` — edit [src/puzzle.js](src/puzzle.js) to load a different
file.

Full schema:

```json
{
  "maze": {
    "size": 13,
    "grid": [
      "#############",
      "#...........#",
      "#.#########.#",
      "...                (size rows total, each size chars long)",
      "#############"
    ]
  },
  "player_start":  [11, 1],
  "monster_start": [3, 11],
  "trap":          [0, 11],
  "wall_ops": [
    { "type": "slide",  "cells_from": [[3, 5]],         "cells_to": [[3, 6]] },
    { "type": "rotate", "cells_from": [[4, 7], [4, 8]], "cells_to": [[3, 7], [3, 8]] },
    { "type": "swap",   "cells_from": [[6, 2]],         "cells_to": [[8, 4]] }
  ],
  "solution": [ ]
}
```

### Field-by-field

- **`maze.size`** (int) — side length of the square grid. The frontend
  reads this at load time and sizes its canvas dynamically. Grids are
  still always square.
- **`maze.grid`** (array of strings) — `size` rows. Each row is `size`
  characters long. `#` = wall, `.` = floor. Coordinates are `[row, col]`
  with row 0 at the top.
- **`player_start`** (`[row, col]`) — must be a floor cell. The player
  is **stationary** and stays on this cell for the whole game.
- **`monster_start`** (`[row, col]`) — must be a floor cell, distinct
  from the player.
- **`trap`** (`[row, col]`) — must be a floor cell. Stepping on this
  cell ends the game as a win. The trap is walkable to the monster
  (unlike the old `exit`, which was impassable).
- **`wall_ops`** (array, optional) — list of one-shot wall operations.
  See below. Missing or empty is allowed (the game immediately enters
  auto-advance and the monster marches until one side wins).
- **`solution`** (array, optional) — the canonical move sequence the
  solver found. Purely informational.

### Coordinate conventions

- `[row, col]`, row 0 at top, col 0 at left.
- Monster tie-break order: **N, S, W, E** (deterministic). Defined in
  [src/monster.js:10](src/monster.js#L10).

## Wall operations

Wall operations are the puzzle mechanic that makes the maze malleable. Each
op is **one-shot per run** — activated at most once — and costs the player
one turn. Activation applies a set of cell toggles atomically:

- Every cell in `cells_from` flips **wall → floor**.
- Every cell in `cells_to`   flips **floor → wall**.

Ops are activated by clicking a cell. Which cells are clickable depends on
the op type (see below). Non-interactable clicks are free.

All wall-op state is managed in [src/wallops.js](src/wallops.js) and
rendered by [src/render.js](src/render.js) which places an icon overlay
(dark circular backdrop + icon PNG) on every clickable cell.

### Op types

Each entry in `wall_ops` has a `type` field that is one of:

#### `"slide"`

Move a single interior wall one step orthogonally into an adjacent floor
cell.

- `cells_from`: **1 cell** — the wall being moved.
- `cells_to`:   **1 cell** — the adjacent floor the wall slides into.
- Clickable: only `cells_from` (the origin wall).
- Icon: [arrowUp/Down/Left/Right.png](public/sprites/icons/), chosen by
  comparing `cells_from[0]` to `cells_to[0]` in
  [src/tiles.js:slideDirection](src/tiles.js#L123).

Example: slide the wall at row 3 col 5 one step east.
```json
{ "type": "slide", "cells_from": [[3, 5]], "cells_to": [[3, 6]] }
```

#### `"rotate"`

Pivot a pair of adjacent walls 90° around a shared corner.

- `cells_from`: **1 or 2 cells** — the wall(s) that leave their current
  position. The generator emits pairs that share a corner with the
  destination, so often only one cell actually vacates.
- `cells_to`:   **1 or 2 cells** — the floor cells that become walls,
  forming the rotated pair.
- Clickable: only `cells_from`.
- Icon: [return.png](public/sprites/icons/return.png).

Example: rotate a horizontal wall pair up-and-around.
```json
{ "type": "rotate", "cells_from": [[4, 7]], "cells_to": [[3, 8]] }
```

#### `"swap"`

Exchange a wall and a floor cell at arbitrary (bounded) distance. The
swap is **symmetric** — the player can click either side.

- `cells_from`: **1 cell** — the wall that becomes floor.
- `cells_to`:   **1 cell** — the floor that becomes wall.
- Clickable: **both** `cells_from` and `cells_to`. See the swap-specific
  branch in [src/wallops.js](src/wallops.js).
- Icon: [swap.png](public/sprites/icons/swap.png).

Example:
```json
{ "type": "swap", "cells_from": [[6, 2]], "cells_to": [[8, 4]] }
```

### Invariants the frontend assumes

The loader validates some of these (and throws on mismatch). Others are
the puzzle generator's responsibility:

1. `grid.length === size` and every row's length is `size`. **(validated)**
2. `player_start`, `monster_start`, and `trap` are inside the grid and
   on a floor cell (not `#`). **(validated)**
3. Every `wall_ops` cell is inside the grid. **(validated)**
4. Every `cells_from` cell is currently `#` (wall) in `maze.grid`.
5. Every `cells_to` cell is currently `.` (floor) in `maze.grid`.
6. `cells_from` and `cells_to` are disjoint (an op never overlaps itself).
7. No op's `cells_from` or `cells_to` overlaps `player_start`,
   `monster_start`, or `trap` at puzzle-load time.
8. A legal sequence of wall ops exists that guides the monster onto the
   trap before it reaches the player.

## Tile & icon configuration

All sprite-related wiring lives in [src/tiles.js](src/tiles.js). To change
the look without touching [src/main.js](src/main.js):

- **`TILESET`** — path, tile size, spacing, and grid dimensions of the
  source tilesheet. Current sheet is 12 cols × 11 rows of 16×16 tiles with
  1px spacing, loaded from [public/sprites/tileset.png](public/sprites/tileset.png).
- **`TILES`** — logical name → tile index (0..131). Tile index =
  `row * cols + col`, zero-indexed from the top-left. Edit these numbers
  to re-skin floor/wall/trap/player/monster.
- **`ICONS`** — wall-op indicator PNG paths. One file per op variant
  (`slide_n`, `slide_s`, `slide_e`, `slide_w`, `rotate`, `swap`).
  These are loaded as individual KaPlay sprites on startup in
  [src/render.js:loadRenderAssets](src/render.js).
- **`ICON_COLORS.backdrop`** — RGB for the dark circle drawn behind each
  icon to keep it visible against any wall color.
- **`TEXT_COLORS`** — RGB for all on-screen text: the HUD, the phrase band
  (`muted` until a word is revealed), and the victory screen.

The tilesheet loader builds an atlas with explicit pixel rects via
[src/tiles.js:buildAtlas](src/tiles.js#L90) because KaPlay's `sliceX`/
`sliceY` doesn't handle inter-tile spacing.

## Monster behavior

Ported from `chase.py`. See [src/monster.js](src/monster.js).

- BFS from monster to player using 4-connected floor moves.
- Neighbor expansion order: **N, S, W, E** (deterministic tie-break).
- **Trap is walkable.** If the monster's shortest path crosses the trap,
  it steps onto it — and the player wins.
- On each player turn (wall-op click), the monster takes **2 BFS steps**,
  repathing between them. A short delay separates the two steps so both
  are visible; input is locked during this window.
- If no path to the player exists, the monster stalls (does not move).
  Two consecutive stalls during auto-advance end the game in a loss.
- Win is checked before catch on each step, though the two conditions
  target different cells so the ordering is only a safety.

## Game loop summary

1. [src/main.js](src/main.js) awaits [fetchPuzzle](src/puzzle.js), then
   initializes KaPlay with a canvas sized to `puzzle.size * TILE_SIZE`.
   Sprite atlas and icon PNGs are loaded; input handlers are wired.
2. [initGame](src/main.js) builds game state (grid, player/monster/trap
   positions, wall-op state) and calls [initRender](src/render.js) to
   draw tiles, entities, and overlay markers. Overlay dimming is computed
   from [legalOpIndices](src/wallops.js).
3. Left-click: [doWallOpClick](src/main.js) resolves the cell via
   [findWallOpAt](src/wallops.js). If the click hits a legal op,
   [applyWallOp](src/wallops.js) mutates the grid, affected tiles are
   redrawn, the op's overlay is destroyed, overlay dimming is refreshed,
   and [doMonsterTurn](src/main.js) runs.
4. The monster takes 2 BFS steps. After each step, win (monster on trap)
   and loss (monster on player) are checked. After step 2, overlay
   dimming is refreshed.
5. If the player has no legal ops after the monster's turn, the game
   enters **auto-advance**: the monster keeps taking turns on an interval
   until it steps on the trap (win) or the player (loss).
6. Win = monster steps on trap. Loss = monster steps on player, or the
   monster stalls twice in a row during auto-advance.
