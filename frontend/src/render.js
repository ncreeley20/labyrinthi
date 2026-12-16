/**
 * Rendering layer — all KaPlay draw calls live here.
 *
 * main.js holds game state; this module translates that state into sprites,
 * overlays, and HUD text. Returns a "handle" from initRender that main.js
 * passes back to later calls (updateTile, moveEntity, refreshOverlays,
 * setHud, clearAll).
 */

import { spriteOf, iconForOp, ICONS, ICON_COLORS } from "./tiles.js";

const TILE_SIZE = 48;
const HUD_HEIGHT = 40;
const HEADER_HEIGHT = 60;
const MOVE_DURATION = 0.15; // seconds for entity movement tween
const WALL_DURATION = 0.15; // seconds for wall appear/disappear
const WORD_REVEAL_DURATION = 0.5;
// RGB color for helper text (HUD status/controls line and on-screen hints).
const HELPER_TEXT_COLOR = [80, 220, 100];

export { TILE_SIZE, HUD_HEIGHT, HEADER_HEIGHT, HELPER_TEXT_COLOR };

/**
 * Convert a grid [row, col] to screen [x, y] (center of the tile).
 */
export function toScreen(row, col) {
  return [
    col * TILE_SIZE + TILE_SIZE / 2,
    row * TILE_SIZE + TILE_SIZE / 2 + HEADER_HEIGHT,
  ];
}

/**
 * Convert screen [x, y] to grid [row, col].
 */
export function screenToGrid(x, y) {
  return [
    Math.floor((y - HEADER_HEIGHT) / TILE_SIZE),
    Math.floor(x / TILE_SIZE),
  ];
}

function tile(k, name) {
  return k.sprite(spriteOf(name), { width: TILE_SIZE, height: TILE_SIZE });
}

function addIconOverlay(k, iconKey, r, c, backdropColor) {
  const [x, y] = toScreen(r, c);
  const [br, bg, bb] = backdropColor;
  const iconSize = Math.floor(TILE_SIZE * 0.75);

  const backdrop = k.add([
    k.pos(x, y),
    k.circle(TILE_SIZE * 0.45),
    k.color(br, bg, bb),
    k.opacity(0.85),
    k.anchor("center"),
    k.z(10),
    "wallop-marker",
  ]);

  const icon = k.add([
    k.pos(x, y),
    k.sprite(`icon_${iconKey}`, { width: iconSize, height: iconSize }),
    k.anchor("center"),
    k.z(11),
    "wallop-marker",
  ]);

  return { backdrop, icon };
}

/**
 * Load sprites that the renderer needs. Called once, after KaPlay is
 * initialized and before the first initRender. Builds the tilesheet atlas
 * and loads every icon PNG as its own KaPlay sprite.
 */
export function loadRenderAssets(k, tileset, buildAtlas) {
  k.loadSpriteAtlas(tileset.path, buildAtlas());
  for (const [name, path] of Object.entries(ICONS)) {
    k.loadSprite(`icon_${name}`, path);
  }
}

/**
 * Build all the KaPlay objects for a fresh game. Returns a handle that
 * later render calls pass back in.
 */
export function initRender(
  k,
  puzzle,
  grid,
  playerPos,
  monsterPos,
  wallOpState,
) {
  const handle = {
    k,
    puzzle,
    tileObjects: [],
    playerObj: null,
    monsterObj: null,
    trapObj: null,
    // wallOpMarkers[i] is an array of { backdrop, icon } pairs for op i.
    // For slide/rotate that's one pair per cells_from cell; for swap, one
    // per cells_from + one per cells_to.
    wallOpMarkers: [],
    hudText: null,
    phraseWords: [],
  };

  // Floor / wall tiles
  for (let r = 0; r < puzzle.size; r++) {
    handle.tileObjects[r] = [];
    for (let c = 0; c < puzzle.size; c++) {
      const [x, y] = toScreen(r, c);
      const name = grid[r][c] === "#" ? "wall" : "floor";
      handle.tileObjects[r][c] = k.add([
        k.pos(x, y),
        tile(k, name),
        k.anchor("center"),
        k.scale(1),
        "tile",
      ]);
    }
  }

  // Trap sprite (sits on top of its floor cell, z below entities)
  {
    const [tx, ty] = toScreen(puzzle.trap[0], puzzle.trap[1]);
    handle.trapObj = k.add([
      k.pos(tx, ty),
      tile(k, "trap"),
      k.anchor("center"),
      k.z(15),
      "entity",
    ]);
  }

  // Wall-op overlays. Stored as { backdrop, icon } records per marker so
  // refreshOverlays can mutate opacity in place.
  // Swaps use their assigned color from the puzzle JSON; slides/rotates use default.
  let fallbackColorIdx = 0;
  for (let i = 0; i < wallOpState.ops.length; i++) {
    const op = wallOpState.ops[i];
    const iconKey = iconForOp(op);
    const markers = [];
    if (iconKey) {
      let color = ICON_COLORS.backdrop;
      if (op.type === "swap") {
        if (op.color && ICON_COLORS.swapColors[op.color]) {
          color = ICON_COLORS.swapColors[op.color];
        } else {
          // Fallback for puzzles without color field
          const name =
            ICON_COLORS.swapColorOrder[
              fallbackColorIdx++ % ICON_COLORS.swapColorOrder.length
            ];
          color = ICON_COLORS.swapColors[name];
        }
      }

      for (const [r, c] of op.cells_from) {
        markers.push(addIconOverlay(k, iconKey, r, c, color));
      }
      if (op.type === "swap") {
        for (const [r, c] of op.cells_to) {
          markers.push(addIconOverlay(k, iconKey, r, c, color));
        }
      }
    }
    handle.wallOpMarkers.push(markers);
  }

  // Player
  {
    const [px, py] = toScreen(playerPos[0], playerPos[1]);
    handle.playerObj = k.add([
      k.pos(px, py),
      tile(k, "player"),
      k.anchor("center"),
      k.z(20),
      "entity",
    ]);
  }

  // Monster
  {
    const [mx, my] = toScreen(monsterPos[0], monsterPos[1]);
    handle.monsterObj = k.add([
      k.pos(mx, my),
      tile(k, "monster"),
      k.anchor("center"),
      k.scale(1),
      k.z(20),
      "entity",
    ]);
  }

  // HUD
  handle.hudText = k.add([
    k.pos(10, puzzle.size * TILE_SIZE + HEADER_HEIGHT + 5),
    k.text("Turn: 0  |  Click a wall op  |  R: restart", { size: 16 }),
    k.color(...HELPER_TEXT_COLOR),
    "hud",
  ]);

  return handle;
}

/**
 * Render the phrase band above the maze. One text object per word, evenly
 * spaced across the canvas width. Unrevealed words show as "?????" matching
 * letter count; revealed words show the actual letters in bright color.
 * Tagged "phrase" so clearAll can sweep them.
 */
export function initPhrase(handle, phrase, revealed) {
  const { k, puzzle } = handle;
  const canvasW = puzzle.size * TILE_SIZE;
  const y = HEADER_HEIGHT / 2;
  const gap = 16;

  // First pass: add each word at a temp pos so we can measure rendered width.
  const objs = [];
  for (let i = 0; i < phrase.length; i++) {
    const word = phrase[i];
    const isRevealed = !!(revealed && revealed[i]);
    const display = isRevealed ? word : "?".repeat(word.length);
    const color = isRevealed ? [255, 230, 120] : [120, 120, 140];

    const obj = k.add([
      k.pos(0, y),
      k.text(display, { size: 24, align: "center" }),
      k.color(color[0], color[1], color[2]),
      k.anchor("center"),
      k.scale(1),
      "phrase",
    ]);
    objs.push(obj);
  }

  // Second pass: lay out end-to-end with `gap` between, centered on canvas.
  const totalWidth =
    objs.reduce((sum, o) => sum + o.width, 0) + gap * (objs.length - 1);
  let x = canvasW / 2 - totalWidth / 2;
  for (const obj of objs) {
    obj.pos.x = x + obj.width / 2;
    x += obj.width + gap;
    handle.phraseWords.push(obj);
  }
}

/**
 * Animate revealing a word: swap placeholder text for the word, then do a
 * scale pop (0.3 -> 1.2 -> 1.0) with a yellow color flash. Returns a
 * Promise that resolves when the animation finishes.
 */
export function animateWordReveal(handle, index, word) {
  const { k } = handle;
  const obj = handle.phraseWords[index];
  if (!obj) return Promise.resolve();

  obj.text = word;
  obj.color = k.rgb(255, 255, 120);
  obj.scale.x = 0.3;
  obj.scale.y = 0.3;

  return new Promise((resolve) => {
    k.tween(
      0,
      1,
      WORD_REVEAL_DURATION,
      (t) => {
        // Scale 0.3 -> 1.2 -> 1.0 via easeOutBack (it overshoots past 1 then settles)
        const s = 0.3 + (1 - 0.3) * t;
        obj.scale.x = s;
        obj.scale.y = s;
      },
      k.easings.easeOutBack,
    ).then(() => {
      obj.scale.x = 1;
      obj.scale.y = 1;
      // Fade color flash from bright yellow down to the final reveal color
      k.tween(
        0,
        1,
        0.3,
        (t) => {
          const r = 255;
          const g = 255 - Math.round(25 * t);
          const b = 120;
          obj.color = k.rgb(r, g, b);
        },
        k.easings.linear,
      ).then(() => {
        obj.color = k.rgb(255, 230, 120);
        resolve();
      });
    });
  });
}

/**
 * Redraw a single tile after a wall op changes it. Animates the transition
 * with a scale pop effect. Returns a Promise that resolves when done.
 */
export function updateTile(handle, grid, r, c) {
  const { k } = handle;
  const [x, y] = toScreen(r, c);
  const name = grid[r][c] === "#" ? "wall" : "floor";
  handle.tileObjects[r][c].destroy();
  const newTile = k.add([
    k.pos(x, y),
    tile(k, name),
    k.anchor("center"),
    k.scale(0),
    "tile",
  ]);
  handle.tileObjects[r][c] = newTile;

  return new Promise((resolve) => {
    k.tween(
      0,
      1,
      WALL_DURATION,
      (t) => {
        newTile.scale.x = t;
        newTile.scale.y = t;
      },
      k.easings.easeOutBack,
    ).then(resolve);
  });
}

/**
 * Move a player or monster sprite to a new grid cell with a smooth tween.
 * `which` is "player" or "monster".
 * Returns a Promise that resolves when the animation completes.
 */
export function moveEntity(handle, which, r, c) {
  const { k } = handle;
  const obj = which === "player" ? handle.playerObj : handle.monsterObj;
  const [tx, ty] = toScreen(r, c);
  const startX = obj.pos.x;
  const startY = obj.pos.y;

  // If no actual movement, resolve immediately
  if (startX === tx && startY === ty) return Promise.resolve();

  return new Promise((resolve) => {
    k.tween(
      0,
      1,
      MOVE_DURATION,
      (t) => {
        obj.pos.x = startX + (tx - startX) * t;
        obj.pos.y = startY + (ty - startY) * t;
      },
      k.easings.easeOutQuad,
    ).then(resolve);
  });
}

/**
 * Destroy the overlay markers for a single op (e.g., after it's activated
 * and spent). Idempotent.
 */
export function destroyOpMarkers(handle, opIndex) {
  for (const marker of handle.wallOpMarkers[opIndex]) {
    marker.backdrop.destroy();
    marker.icon.destroy();
  }
  handle.wallOpMarkers[opIndex] = [];
}

/**
 * Dim blocked ops and restore legal ops. `legalIndices` is a Set<number>
 * of op indices that are currently legal. Mutates existing overlay
 * objects' opacity in place — no destroy/recreate — to avoid flicker.
 */
export function refreshOverlays(handle, legalIndices) {
  for (let i = 0; i < handle.wallOpMarkers.length; i++) {
    const legal = legalIndices.has(i);
    const backdropOpacity = legal ? 0.85 : 0.3;
    const iconOpacity = legal ? 1.0 : 0.3;
    for (const marker of handle.wallOpMarkers[i]) {
      marker.backdrop.opacity = backdropOpacity;
      marker.icon.opacity = iconOpacity;
    }
  }
}

/**
 * Write the HUD text. Pass a plain string.
 */
export function setHud(handle, msg) {
  handle.hudText.text = msg;
}

/**
 * Play the monster-rage animation: shake + scale pulse + red tint.
 * Returns a Promise that resolves when the animation finishes.
 */
export function animateMonsterRage(handle) {
  const { k } = handle;
  const obj = handle.monsterObj;
  const origX = obj.pos.x;
  const origY = obj.pos.y;
  const shakeDuration = 0.6;
  const shakeAmount = 4;

  return new Promise((resolve) => {
    // Shake + scale up
    k.tween(
      0,
      1,
      shakeDuration,
      (t) => {
        // Rapid shake using sin
        const shake = Math.sin(t * Math.PI * 10) * shakeAmount * (1 - t * 0.5);
        obj.pos.x = origX + shake;
        // Scale pulse
        const s = 1 + 0.3 * Math.sin(t * Math.PI);
        obj.scale.x = s;
        obj.scale.y = s;
      },
      k.easings.linear,
    ).then(() => {
      obj.pos.x = origX;
      obj.pos.y = origY;
      obj.scale.x = 1.15;
      obj.scale.y = 1.15;
      resolve();
    });
  });
}

/**
 * Animate a wall cell being smashed: scale pop to 0 + replaced with floor.
 * Returns a Promise that resolves when done.
 */
export function animateWallSmash(handle, grid, r, c) {
  const { k } = handle;
  const old = handle.tileObjects[r][c];
  const [x, y] = toScreen(r, c);
  const smashDuration = 0.12;

  return new Promise((resolve) => {
    // Shrink old wall to nothing
    k.tween(
      1,
      0,
      smashDuration,
      (t) => {
        old.scale.x = t;
        old.scale.y = t;
      },
      k.easings.easeInBack,
    ).then(() => {
      old.destroy();
      // Replace with floor tile
      grid[r][c] = ".";
      const newTile = k.add([
        k.pos(x, y),
        tile(k, "floor"),
        k.anchor("center"),
        "tile",
      ]);
      handle.tileObjects[r][c] = newTile;
      resolve();
    });
  });
}

/**
 * Destroy every object this module created. Used on restart.
 */
export function clearAll(handle) {
  const { k } = handle;
  k.destroyAll("tile");
  k.destroyAll("entity");
  k.destroyAll("wallop-marker");
  k.destroyAll("hud");
  k.destroyAll("phrase");
  handle.phraseWords = [];
}
