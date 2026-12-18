import assert from "node:assert/strict";
import test from "node:test";
import { readRelations, relationsJson } from "./persona.ts";

test("a persona is the index of related people and things", () => {
  const raw = relationsJson([
    { id: "person-b", of: "npc", bond: "仇人", cares: false, theirCare: true },
    { id: "knife", of: "item", bond: "旧刀", cares: true, theirCare: false },
  ]);
  const rows = readRelations(raw);
  assert.equal(rows[0]?.theirCare, true);
  assert.equal(rows[1]?.of, "item");
  assert.equal(rows[1]?.cares, true);
  assert.equal(readRelations("").length, 0);
});
