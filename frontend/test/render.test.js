import { test } from "node:test";
import assert from "node:assert/strict";
import { initRender, setHud, HUD_COLOR } from "../src/render.js";

// Minimal KaPlay stand-in: components are tagged plain objects, and k.add
// returns an object that records the components it was built from.
function fakeKaplay() {
  const added = [];
  const comp = (type) => (...args) => ({ type, args });
  const k = {
    added,
    pos: comp("pos"),
    sprite: comp("sprite"),
    anchor: comp("anchor"),
    scale: comp("scale"),
    z: comp("z"),
    circle: comp("circle"),
    color: comp("color"),
    opacity: comp("opacity"),
    text: (text, opts) => ({ type: "text", args: [text, opts] }),
    add(comps) {
      const obj = { comps, tags: comps.filter((c) => typeof c === "string") };
      const t = comps.find((c) => c && c.type === "text");
      if (t) obj.text = t.args[0];
      added.push(obj);
      return obj;
    },
  };
  return k;
}

function renderHud() {
  const k = fakeKaplay();
  const puzzle = { size: 2, trap: [0, 1] };
  const grid = [
    [".", "."],
    [".", "#"],
  ];
  const handle = initRender(k, puzzle, grid, [0, 0], [1, 0], { ops: [] });
  const hud = k.added.find((o) => o.tags.includes("hud"));
  return { handle, hud };
}

test("HUD_COLOR is bright green", () => {
  assert.deepEqual(HUD_COLOR, [0, 255, 0]);
});

test("info bar text is rendered in bright green", () => {
  const { hud } = renderHud();
  assert.ok(hud, "HUD text object should be added");
  const color = hud.comps.find((c) => c && c.type === "color");
  assert.deepEqual(color.args, [0, 255, 0]);
});

test("info bar stays green when level/retry text is updated", () => {
  const { handle, hud } = renderHud();
  setHud(handle, "Turn: 3  |  Click a wall op  |  R: retry  |  Level 2/4");
  assert.equal(hud.text, "Turn: 3  |  Click a wall op  |  R: retry  |  Level 2/4");
  const color = hud.comps.find((c) => c && c.type === "color");
  assert.deepEqual(color.args, [0, 255, 0]);
});
