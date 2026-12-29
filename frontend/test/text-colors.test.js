import test from "node:test";
import assert from "node:assert/strict";
import { initRender, initPhrase, animateWordReveal } from "../src/render.js";

/**
 * Minimal KaPlay stand-in: components are plain objects merged by add(), and
 * tweens run instantly, stepping through start, middle, and end.
 */
function fakeKaplay() {
  const texts = [];
  const none = () => ({});
  return {
    texts,
    add(components) {
      const obj = Object.assign({}, ...components.filter((c) => c instanceof Object));
      if ("text" in obj) {
        // Record every color the text is ever given.
        const colors = [obj.color];
        Object.defineProperty(obj, "color", {
          get: () => colors.at(-1),
          set: (c) => colors.push(c),
        });
        texts.push({ obj, colors });
      }
      return obj;
    },
    text: (text) => ({ text, width: 10 }),
    color: (...rgb) => ({ color: rgb }),
    rgb: (...rgb) => rgb,
    pos: (x, y) => ({ pos: { x, y } }),
    scale: (s) => ({ scale: { x: s, y: s } }),
    sprite: none,
    anchor: none,
    z: none,
    tween(from, to, _duration, onUpdate) {
      for (const t of [from, (from + to) / 2, to]) onUpdate(t);
      return Promise.resolve();
    },
    easings: {},
  };
}

function assertAllGreen(texts) {
  for (const { obj, colors } of texts) {
    for (const color of colors) {
      const [r, g, b] = color ?? [255, 255, 255]; // KaPlay draws white by default
      assert.ok(g > r && g > b, `"${obj.text}" drawn in rgb(${r}, ${g}, ${b})`);
    }
  }
}

function render(revealed) {
  const k = fakeKaplay();
  const puzzle = { size: 2, trap: [0, 1] };
  const grid = [
    [".", "."],
    [".", "#"],
  ];
  const handle = initRender(k, puzzle, grid, [0, 0], [1, 0], { ops: [] });
  initPhrase(handle, ["vis", "telimus"], revealed);
  return { k, handle };
}

test("HUD and phrase text is green", () => {
  const { k } = render([true, false]);
  assert.deepEqual(
    k.texts.slice(1).map(({ obj }) => obj.text),
    ["vis", "???????"],
  );
  assertAllGreen(k.texts);
});

test("revealed words stay distinguishable from unrevealed ones", () => {
  const { handle } = render([true, false]);
  const [revealed, hidden] = handle.phraseWords;
  assert.notDeepEqual(revealed.color, hidden.color);
});

test("word reveal stays green and settles on the revealed color", async () => {
  const { k, handle } = render([true, false]);
  await animateWordReveal(handle, 1, "telimus");
  assertAllGreen(k.texts);
  assert.deepEqual(handle.phraseWords[1].color, handle.phraseWords[0].color);
});
