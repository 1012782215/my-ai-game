import assert from "node:assert/strict";
import test from "node:test";
import { buildLocalMap, exitsReachable, floorChar, layBiomes, mapRow, mulberry32 } from "./mapgen.ts";

test("local map exits stay open", () => {
  const rng = mulberry32(7);
  for (const biome of ["town", "village", "wild"] as const) {
    const tiles = buildLocalMap(biome, 12, rng);
    assert.equal(exitsReachable(tiles, floorChar(biome)), true);
    const mid = 6;
    assert.equal(tiles[mid].includes("+"), false);
    assert.equal(tiles.some((row) => row[mid] === "+"), false);
  }
});

test("biomes always include a town", () => {
  const grid = layBiomes(8, 8, mulberry32(3));
  assert.equal(grid.some((row) => row.includes("town")), true);
  assert.equal(grid.length, 8);
  assert.equal(grid[0].length, 8);
});

test("row mapping stays inside the neighbor", () => {
  assert.equal(mapRow(0, 10, 16), 0);
  assert.equal(mapRow(9, 10, 16), 15);
});
