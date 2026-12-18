import assert from "node:assert/strict";
import test from "node:test";
import { normalizeBonds } from "./bond.ts";

test("relationships stay whatever the world asked for", () => {
  const bonds = normalizeBonds({
    bonds: [
      { bond: "仇人", a: "灯塔看守", b: "对岸的人", form: "person", say: "我跟{other}有仇。", wronged: "你帮了{other}？", cares: false },
      { bond: "宠物", a: "渔人", b: "他的狗", form: "pet", say: "我的狗叫{other}。", wronged: "你碰了我的狗。", cares: true },
      { bond: "旧刀", a: "铁匠", b: "那把刀", form: "thing", say: "我的刀叫{other}。", wronged: "那是我的刀。", cares: true },
    ],
  });
  assert.deepEqual(bonds.map((row) => row.bond), ["仇人", "宠物", "旧刀"]);
  assert.deepEqual(bonds.map((row) => row.form), ["person", "pet", "thing"]);
  assert.equal(bonds.some((row) => row.bond === "亲人"), false);
});
