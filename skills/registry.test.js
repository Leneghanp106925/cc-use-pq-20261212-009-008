import { test } from "node:test";
import assert from "node:assert/strict";
import { Registry, sorted, integer, refs } from "./registry.js";
import { shop } from "../scenarios/example.js";
const data = shop();
const tree = new Registry(data.skills);
const crew = (id) => data.people.find((p) => p.id === id);
test("资格关系覆盖全图但邻域只包含指定层", () => {
  assert.equal(tree.nodes.size, 189);
  let nodes = tree.window("CNC");
  assert.equal(nodes[0].level, 0);
  assert.equal(nodes[0].id, "CNC");
  assert.ok(nodes.find((n) => n.id === "C59"));
  assert.ok(nodes.find((n) => n.id === "TURN"));
  assert.ok(!nodes.find((n) => n.id === "SAFE"));
  assert.equal(tree.window("CNC", 0).length, 1);
  const two = tree.window("CNC", 2);
  assert.equal(two.filter((n) => n.id === "SAFE").length, 1);
  assert.equal(two.find((n) => n.id === "SAFE").level, 2);
  let edge = nodes[0].all.pop();
  assert.ok(tree.dependencies("CNC").includes(edge));
  assert.throws(() => tree.window("UNKNOWN"), /未知技能/);
  assert.throws(() => tree.window("OLD", 5), /范围/);
});
test("老量测和新量测各自满足互认，停证不能越过必要前置", () => {
  let li = tree.rate(crew("LI").certs, 0, 16);
  let wu = tree.rate(crew("WU").certs, 0, 10);
  assert.deepEqual(li.get("GAUGE").options, ["OLD"]);
  assert.deepEqual(wu.get("GAUGE").options, ["NEW"]);
  assert.equal(li.get("CNC").ok, true);
  assert.equal(wu.get("CNC").ok, true);
  let blocked = tree.rate(crew("LI").certs, 0, 16, ["SAFE"]);
  assert.equal(blocked.get("TURN").ok, false);
  assert.equal(blocked.get("CNC").ok, false);
  assert.equal(blocked.get("GAUGE").ok, false);
  let why = tree.explain("CNC", blocked);
  assert.equal(why.filter((x) => x.id === "SAFE").length, 1);
  assert.match(why.find((x) => x.id === "SAFE").missing.join(""), /暂停/);
  assert.equal(tree.rate(crew("WU").certs, 0, 10, ["OLD"]).get("CNC").ok, true);
});
test("单张证书需要覆盖完整工作时间", () => {
  let wu = crew("WU");
  assert.equal(tree.rate(wu.certs, 9, 10).get("TURN").ok, true);
  assert.equal(tree.rate(wu.certs, 9, 11).get("TURN").ok, false);
  let extended = wu.certs.concat(
    wu.certs.map((c) => ({ ...c, from: 10, until: 16 })),
  );
  assert.equal(tree.rate(extended, 9, 11).get("CNC").ok, false);
  assert.equal(tree.rate(extended, 10, 11).get("CNC").ok, true);
  assert.throws(() => tree.rate(extended, 10, 10), /范围/);
  assert.throws(
    () => tree.rate([{ skill: "CNC", from: 0, until: 1 }], 0, 1),
    /组合/,
  );
  assert.throws(() => tree.rate([], 0, 1, ["NONE"]), /未知代号/);
});
test("任一可替代分支的循环也要报出", () => {
  let source = shop();
  source.skills[0].any.push("CNC");
  assert.throws(
    () => new Registry(source.skills),
    /SAFE → TURN → SAFE|SAFE → CNC → TURN → SAFE/,
  );
  assert.throws(() => new Registry([...data.skills, data.skills[0]]), /重复/);
  assert.throws(
    () => new Registry([{ ...data.skills[0], direct: false }]),
    /无判据/,
  );
  assert.throws(
    () => new Registry([{ ...data.skills[0], all: ["OTHER"] }]),
    /未知/,
  );
  assert.throws(() => new Registry([{ ...data.skills[0], id: "bad" }]), /代号/);
});
test("顺序与输入排列无关，前置必须先判", () => {
  let r = new Registry(data.skills.slice().reverse());
  for (let key of r.order) {
    for (let needed of r.dependencies(key)) {
      assert.ok(r.order.indexOf(needed) < r.order.indexOf(key));
    }
  }
  assert.equal(r.rate(crew("MA").certs, 0, 1).get("SIGN").ok, true);
  assert.throws(() => refs(["OLD", "OLD"], r.nodes), /列表/);
  assert.throws(() => integer("3", 1, 5), /范围/);
  assert.deepEqual(
    sorted(new Map(), () => []),
    [],
  );
});
