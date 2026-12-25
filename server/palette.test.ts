import assert from "node:assert/strict";
import test from "node:test";
import { defaultPalette, settlePalette } from "./palette.ts";

test("identical colors keep the paper and use the farther ink", () => {
  const palette = settlePalette({ paper: "#111111", ink: "#111111", muted: "#222222", quest: "#111111", shop: "#111111", foe: "#111111" });
  assert.equal(palette.paper, "#111111");
  assert.equal(palette.ink, "#ffffff");
  assert.notEqual(palette.quest, palette.ink);
  assert.notEqual(palette.shop, palette.ink);
  assert.notEqual(palette.foe, palette.ink);
  assert.notEqual(palette.quest, palette.shop);
  assert.notEqual(palette.quest, palette.foe);
  assert.notEqual(palette.shop, palette.foe);
});

test("colors that are not hex fall back to the default palette", () => {
  assert.deepEqual(settlePalette({ paper: "黑", ink: "白" }), defaultPalette());
});

test("a dark page keeps its paper and flips the ink to white", () => {
  const palette = settlePalette({ paper: "#1b2430", ink: "#243044", muted: "#2a3544", quest: "#d7b56d", shop: "#8fbf9f", foe: "#c46b6b" });
  assert.equal(palette.paper, "#1b2430");
  assert.equal(palette.ink, "#ffffff");
  assert.equal(palette.quest, "#d7b56d");
  assert.equal(palette.shop, "#8fbf9f");
  assert.equal(palette.foe, "#c46b6b");
  assert.notEqual(palette.quest, palette.ink);
  assert.notEqual(palette.shop, palette.ink);
  assert.notEqual(palette.foe, palette.ink);
});

test("a color that disappears into the page becomes a distinct accent, not ink", () => {
  const palette = settlePalette({ paper: "#f4efe4", ink: "#1c1a17", muted: "#f6f1e6", quest: "金黄", shop: "#6b4f2a", foe: "#7a2e2e" });
  assert.equal(palette.paper, "#f4efe4");
  assert.equal(palette.ink, "#1c1a17");
  assert.equal(palette.muted, "#1c1a17");
  assert.notEqual(palette.quest, palette.ink);
  assert.notEqual(palette.shop, palette.ink);
  assert.notEqual(palette.shop, palette.quest);
  assert.notEqual(palette.foe, palette.ink);
  assert.notEqual(palette.foe, palette.quest);
  assert.notEqual(palette.foe, palette.shop);
});

test("default accents are not the same as ink", () => {
  const palette = defaultPalette();
  assert.notEqual(palette.quest, palette.ink);
  assert.notEqual(palette.shop, palette.ink);
  assert.notEqual(palette.foe, palette.ink);
});
