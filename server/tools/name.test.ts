import assert from "node:assert/strict";
import test from "node:test";
import { fillName, type NameContext } from "./name.ts";

const world: NameContext = { pitch: "盐与灯塔的海边", tone: "潮气和旧灯", truths: ["路是连着的"] };

test("offline names come from the pitch", () => {
  const used = new Set<string>();
  const town = fillName(world, { kind: "region", hint: "town" }, 0, used);
  used.add(town);
  const village = fillName(world, { kind: "region", hint: "village" }, 1, used);
  used.add(village);
  const person = fillName(world, { kind: "person", hint: "居民" }, 2, used);
  assert.match(town, /城$/);
  assert.match(village, /镇$/);
  assert.equal(/[城镇]$/.test(person), false);
  assert.equal(town.includes("盐") || town.includes("灯") || town.includes("塔") || town.includes("海"), true);
});

test("many places stay distinct", () => {
  const used = new Set<string>();
  const names: string[] = [];
  for (let index = 0; index < 12; index += 1) {
    const name = fillName(world, { kind: "region", hint: index % 2 ? "village" : "town" }, index, used);
    used.add(name);
    names.push(name);
  }
  assert.equal(new Set(names).size, names.length);
});
