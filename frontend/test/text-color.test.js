import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { initRender, initPhrase, animateWordReveal } from "../src/render.js";

const RED = [255, 0, 0];

/** Minimal KaPlay stand-in: records added objects, runs tweens instantly. */
function fakeKaplay() {
  const added = [];
  const k = {
    added,
    easings: {},
    pos: (x, y) => ({ pos: { x, y } }),
    text: (text) => ({ text, width: 10 }),
    color: (...rgb) => ({ color: rgb }),
    rgb: (...rgb) => rgb,
    scale: (s) => ({ scale: { x: s, y: s } }),
    sprite: () => ({}),
    anchor: () => ({}),
    z: () => ({}),
    add(comps) {
      const obj = Object.assign({}, ...comps.filter((c) => typeof c === "object"));
      added.push(obj);
      return obj;
    },
    tween(from, to, duration, set) {
      set(to);
      return Promise.resolve();
    },
  };
  return k;
}

test("HUD and phrase text are red, before and after a word reveal", async () => {
  const k = fakeKaplay();
  const puzzle = { size: 1, trap: [0, 0], wallOps: [] };
  const wallOpState = { ops: [], used: [] };
  const handle = initRender(k, puzzle, [["."]], [0, 0], [0, 0], wallOpState);
  initPhrase(handle, ["one", "two"], [true, false]);

  const texts = k.added.filter((o) => "text" in o);
  assert.equal(texts.length, 3);
  for (const o of texts) assert.deepEqual(o.color, RED, o.text);

  await animateWordReveal(handle, 1, "two");
  assert.equal(handle.phraseWords[1].text, "two");
  assert.deepEqual(handle.phraseWords[1].color, RED);
});

// main.js boots the game on import, so check its text objects at source level.
test("every text object in main.js uses TEXT_COLOR", () => {
  const src = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
  const texts = src.match(/k\.text\(/g);
  const red = src.match(/k\.text\(.*\),\s*k\.color\(\.\.\.TEXT_COLOR\)/g);
  assert.equal(red?.length, texts.length);
});
