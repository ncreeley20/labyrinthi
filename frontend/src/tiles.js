/**
 * Tileset configuration.
 *
 * One place to change which tile in the tilesheet represents what. Edit the
 * numbers in TILES to rewire visuals without touching main.js.
 *
 * Tilesheet layout (from source):
 *   - 16x16 px tiles
 *   - 1 px spacing between tiles
 *   - 12 columns x 11 rows = 132 tiles total
 *   - Tile index = row * 12 + col, zero-indexed from top-left
 *
 * Drop the tilesheet file at `public/sprites/tileset.png` (or change the path
 * below). KaPlay's `sliceX`/`sliceY` loader doesn't handle padding, so we
 * build an atlas with explicit pixel rects via `buildAtlas()`.
 */

export const TILESET = {
  path: "/sprites/tileset.png",
  tileSize: 16,
  spacing: 1,
  cols: 12,
  rows: 11,
};

/**
 * Logical name -> tile index (0..131) into the tilesheet.
 *
 * These are PLACEHOLDERS — replace each number with the index of the tile
 * you want to use for that role. Tile index = row * 12 + col.
 *
 * For example, if your wall tile is in row 3, col 5, set wall: 41 (3*12+5).
 *
 * Wall-op indicators are NOT tilesheet sprites — they're individual PNGs
 * loaded from `public/sprites/icons/`. See ICONS below.
 */
export const TILES = {
  // Terrain
  floor: 48,
  wall: 40,
  trap: 41,

  // Entities
  player: 85,
  monster: 109,
};

/**
 * Wall-op icons as individual PNG files. Drop one file per entry into
 * `public/sprites/icons/` (or change the paths below). Each file loads
 * as its own KaPlay sprite on startup.
 *
 * Files expected:
 *   slide_n.png  — up-arrow icon
 *   slide_s.png  — down-arrow icon
 *   slide_e.png  — right-arrow icon
 *   slide_w.png  — left-arrow icon
 *   rotate.png   — rotation/refresh icon
 *   swap.png     — two-way swap icon
 *
 * Edit the paths to rename or relocate without touching main.js.
 */
export const ICONS = {
  slide_n: "/sprites/icons/arrowUp.png",
  slide_s: "/sprites/icons/arrowDown.png",
  slide_e: "/sprites/icons/arrowRight.png",
  slide_w: "/sprites/icons/arrowLeft.png",
  rotate: "/sprites/icons/return.png",
  swap: "/sprites/icons/swap.png",
};

/**
 * RGB color tuple for the dark circular backdrop drawn behind each icon,
 * so the icon stays visible against any wall color.
 */
export const ICON_COLORS = {
  backdrop: [15, 15, 20], // near-black — used for slides and rotates
  /** Named swap colors — referenced by the "color" field in puzzle JSON. */
  swapColors: {
    red: [180, 60, 60],
    blue: [60, 120, 180],
    green: [60, 160, 80],
    gold: [180, 140, 40],
    purple: [140, 60, 180],
    cyan: [40, 180, 180],
    orange: [200, 110, 40],
    pink: [200, 80, 140],
    lime: [120, 200, 40],
    slate: [100, 120, 160],
  },
  /** Ordered list for fallback if a swap has no color assigned. */
  swapColorOrder: [
    "red",
    "blue",
    "green",
    "gold",
    "purple",
    "cyan",
    "orange",
    "pink",
    "lime",
    "slate",
  ],
};

/**
 * RGB color tuples for all on-screen text (HUD, phrase band, victory screen).
 */
export const TEXT_COLORS = {
  primary: [80, 220, 100],
  muted: [60, 140, 75], // unrevealed phrase words
  flash: [170, 255, 180], // start of the word-reveal flash, fades to primary
};

/**
 * Build a KaPlay sprite atlas entry for every tile in the sheet.
 *
 * Returns an object of the form:
 *   { "t0": { x, y, width, height }, "t1": {...}, ... }
 *
 * Pass this to `k.loadSpriteAtlas(TILESET.path, buildAtlas())`. Each tile
 * becomes its own sprite named "t<index>" that you can reference via
 * `k.sprite("t5")` for tile index 5.
 */
export function buildAtlas() {
  const { tileSize, spacing, cols, rows } = TILESET;
  const atlas = {};
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const idx = row * cols + col;
      atlas[`t${idx}`] = {
        x: col * (tileSize + spacing),
        y: row * (tileSize + spacing),
        width: tileSize,
        height: tileSize,
      };
    }
  }
  return atlas;
}

/**
 * Returns the KaPlay sprite name for a logical TILES entry.
 * Usage: `k.sprite(spriteOf("wall"))`.
 */
export function spriteOf(name) {
  const idx = TILES[name];
  if (idx === undefined) {
    throw new Error(`Unknown tile name: ${name}`);
  }
  return `t${idx}`;
}

/**
 * Derive slide direction ("n"|"s"|"e"|"w") from a slide WallOp's cells.
 * `op.cells_from[0]` is the origin wall, `op.cells_to[0]` the destination.
 */
export function slideDirection(op) {
  const [fr, fc] = op.cells_from[0];
  const [tr, tc] = op.cells_to[0];
  if (tr < fr) return "n";
  if (tr > fr) return "s";
  if (tc > fc) return "e";
  return "w";
}

/**
 * Returns the icon key (for ICONS) for a given wall op, or null if none
 * applies. Use this key as `icon_${name}` in KaPlay sprite calls.
 */
export function iconForOp(op) {
  if (op.type === "slide") return `slide_${slideDirection(op)}`;
  if (op.type === "rotate") return "rotate";
  if (op.type === "swap") return "swap";
  return null;
}
