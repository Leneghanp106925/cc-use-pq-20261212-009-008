import test from "node:test";
import assert from "node:assert/strict";
import { Floor, Teams, overlaps } from "./floor.js";
import { shop } from "../scenarios/example.js";
const floor = new Floor(shop());
test("班段端点和故障时刻按左闭右开", () => {
  assert.equal(overlaps({ start: 0, end: 2 }, { start: 2, end: 3 }), false);
  let teams = new Teams(floor, {
    blocks: [
      { id: "M2", start: 4, end: 7 },
      { id: "HE", start: 3, end: 5 },
    ],
  });
  let first = teams.inspect("JA", 0);
  assert.deepEqual(first.machines, ["M1", "M2"]);
  assert.ok(!first.skills[1].eligible.includes("HE"));
  assert.equal(
    first.skills[1].declined.find((p) => p.id === "HE").why[0],
    "非完整出勤",
  );
  assert.deepEqual(teams.inspect("JA", 1).machines, ["M1"]);
  assert.throws(() => teams.inspect("JA", 2), /范围/);
  assert.throws(() => teams.inspect("JB", -1), /范围/);
  assert.equal(floor.machines.get("M2").windows[0].start, 0);
});
test("单人虽兼有两种资格，同一工序仍要两人", () => {
  let teams = new Teams(floor, {
    blocks: ["HE", "MA", "WU"].map((id) => ({ id, start: 0, end: 16 })),
  });
  let info = teams.inspect("JA", 0);
  assert.deepEqual(
    info.skills.map((row) => row.eligible),
    [["LI"], ["LI"]],
  );
  assert.deepEqual([...teams.options("JA")], []);
  const crews = [
    ...teams.crews([
      { eligible: ["A", "B"] },
      { eligible: ["A", "C"] },
      { eligible: ["B", "C"] },
    ]),
  ];
  assert.deepEqual(crews, [
    ["A", "C", "B"],
    ["B", "A", "C"],
  ]);
  assert.ok(
    [...new Teams(floor).options("JA")].every((o) => o.crew[0] !== o.crew[1]),
  );
});
test("固定人机和开始后资格失效，不得自动换人", () => {
  const lock = { task: "JA", start: 0, machine: "M2", crew: ["LI", "HE"] };
  const settings = { pins: [lock] };
  let team = new Teams(floor, settings);
  lock.start = 1;
  let options = [...team.options("JA")];
  assert.equal(options.length, 1);
  assert.equal(options[0].start, 0);
  assert.equal(options[0].end, 4);
  assert.equal(options[0].machine, "M2");
  assert.deepEqual(options[0].crew, ["LI", "HE"]);
  let blocked = new Teams(floor, { ...settings, paused: ["OLD"] });
  assert.deepEqual([...blocked.options("JA")], []);
  assert.ok([...blocked.options("JB")].length > 0);
  assert.throws(() => floor.settings({ pins: [lock, lock] }), /重复/);
  assert.throws(
    () => floor.settings({ pins: [{ ...lock, crew: ["LI"] }] }),
    /人员/,
  );
});
test("异常人员班次和工艺不进入试排", () => {
  let source = shop();
  source.people[0].windows = [
    { start: 0, end: 4 },
    { start: 3, end: 8 },
  ];
  assert.throws(() => new Floor(source), /范围/);
  source = shop();
  source.orders[0].after = ["JE"];
  assert.throws(() => new Floor(source), /循环/);
  source = shop();
  source.people[1].id = "D1";
  assert.throws(() => new Floor(source), /重复/);
  source = shop();
  source.machines[0].tools = [];
  assert.throws(() => new Floor(source), /工艺/);
  source = shop();
  source.orders[1].due = 3;
  assert.throws(() => new Floor(source), /范围/);
  assert.throws(
    () => floor.settings({ blocks: [{ id: "ZZ", start: 0, end: 4 }] }),
    /不存在/,
  );
});
test("短暂空档前后的出勤不能拼接", () => {
  let source = shop();
  source.people[0].windows = [
    { start: 0, end: 1 },
    { start: 2, end: 10 },
  ];
  let local = new Floor(source);
  let team = new Teams(local);
  assert.ok(!team.inspect("JA", 0).skills[0].eligible.includes("LI"));
  assert.ok(team.inspect("JF", 6).skills[0].eligible.includes("LI"));
  assert.ok(new Teams(floor).inspect("JA", 0).skills[0].eligible.includes("LI"));
  assert.ok(!team.inspect("JF", 8).skills[0].eligible.includes("WU"));
});
