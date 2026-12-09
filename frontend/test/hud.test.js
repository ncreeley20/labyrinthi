import { test } from "node:test";
import assert from "node:assert/strict";
import { HUD_TEXT_COLOR, initRender } from "../src/render.js";

test("help bar text color is green", () => {
  const [r, g, b] = HUD_TEXT_COLOR;
  assert.ok(g > r && g > b, `expected green-dominant RGB, got ${HUD_TEXT_COLOR}`);
});

test("help bar (turn, retry, level) text is drawn in HUD_TEXT_COLOR", () => {
  // Minimal KaPlay stand-in: every component fn returns a tagged record,
  // and add() returns the component list so we can inspect it.
  const k = new Proxy(
    {},
    {
      get: (_, name) =>
        name === "add"
          ? (comps) => ({ comps })
          : (...args) => ({ name, args }),
    },
  );
  const puzzle = { size: 1, trap: [0, 0] };
  const handle = initRender(k, puzzle, [["."]], [0, 0], [0, 0], { ops: [] });

  const color = handle.hudText.comps.find((c) => c.name === "color");
  assert.deepEqual(color.args, HUD_TEXT_COLOR);
  assert.ok(handle.hudText.comps.includes("hud"));
});
