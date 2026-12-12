import test from "node:test";
import assert from "node:assert/strict";
import { Floor } from "./floor.js";
import { plan, conflict, audit } from "./search.js";
import { shop } from "../scenarios/example.js";
const floor = new Floor(shop());
const base = plan(floor);
test("先排原线和新线会抢一号机，允许重选机位保全两单", () => {
  assert.equal(base.status, "最优");
  assert.equal(base.score, 55);
  assert.equal(base.slots.length, 7);
  assert.deepEqual(base.issues, []);
  let first = base.slots.find((s) => s.task === "JA");
  let supply = base.slots.find((s) => s.task === "JB");
  assert.equal(first.machine, "M2");
  assert.equal(supply.machine, "M1");
  assert.equal(conflict(first, supply), null);
  assert.equal(conflict(first, { ...supply, machine: "M2" }), "M2");
  assert.equal(conflict(first, { ...supply, crew: ["LI"] }), "LI");
  assert.equal(conflict(first, { ...first, start: 4, end: 8 }), null);
  assert.equal(audit(floor, {}, base.slots), 55);
});
test("一项资格暂停会阻断后续整套交验", () => {
  let settings = { paused: ["OLD"] };
  let trial = plan(floor, settings);
  assert.equal(trial.score, 40);
  assert.deepEqual(
    trial.issues.map((row) => row.id),
    ["JE", "JG"],
  );
  let ja = trial.slots.find((s) => s.task === "JA");
  assert.equal(ja.crew[0], "WU");
  assert.equal(trial.slots.find((s) => s.task === "JB").crew[0], "LI");
  assert.equal(audit(floor, settings, trial.slots), 40);
  assert.throws(() => audit(floor, settings, base.slots), /资质/);
  let only = plan(floor, { paused: ["GAUGE"] });
  assert.deepEqual(
    only.slots.map((x) => x.task),
    ["JB"],
  );
  assert.equal(only.score, 8);
});
test("工序被锁时上游不能为空，冲突锁定不作为零分排程", () => {
  let last = base.slots.find((x) => x.task === "JE");
  let config = { pins: [last], paused: ["TURN"] };
  let result = plan(floor, config);
  assert.equal(result.status, "锁定不可行");
  assert.equal(result.score, null);
  assert.ok(result.issues.some((i) => i.id === "JA"));
  assert.throws(() => audit(floor, config, []), /锁定/);
  let empty = plan(floor, { paused: ["TURN"] });
  assert.equal(empty.status, "最优");
  assert.equal(empty.score, 0);
  assert.equal(audit(floor, { paused: ["TURN"] }, empty.slots), 0);
});
test("重验时拒绝改时长、重复岗位、伪造前序和设备", () => {
  let first = base.slots[0];
  assert.throws(() => audit(floor, {}, [first, first]), /重复/);
  assert.throws(() => audit(floor, {}, [{ ...first, end: 5 }]), /工时/);
  assert.throws(
    () => audit(floor, {}, [{ ...first, crew: ["LI", "LI"] }]),
    /兼岗/,
  );
  assert.throws(() => audit(floor, {}, [{ ...first, machine: "D1" }]), /设备/);
  assert.throws(
    () => audit(floor, {}, [base.slots.find((s) => s.task === "JD")]),
    /前序/,
  );
  let collision = { ...first, machine: "M1" };
  assert.throws(() => audit(floor, {}, [collision, base.slots[1]]), /冲突/);
});
test("搜索打断时只承诺已经实际核验的结果", () => {
  let unknown = plan(floor, {}, 1);
  assert.equal(unknown.score, null);
  assert.equal(unknown.status, "未判定");
  assert.equal(unknown.visited, 1);
  let limited = plan(floor, {}, 20);
  assert.equal(limited.status, "可行试排");
  assert.ok(limited.score < 55);
  assert.equal(audit(floor, {}, limited.slots), limited.score);
  assert.throws(() => plan(floor, {}, 0), /范围/);
});
test("小车间枚举所有工序子集独立核对最高价值", () => {
  for (let len of [2, 3, 4, 5]) {
    let source = shop();
    source.orders = Array.from({ length: len }, (_, i) => ({
      id: "J" + i,
      name: "短单",
      roles: ["FIT"],
      tool: "FIT",
      release: i,
      due: i + 3,
      duration: 3,
      after: [],
      value: i + 1,
    }));
    let floor = new Floor(source);
    let optimum = 0;
    for (let mask = 0; mask < 2 ** len; mask++) {
      let busy = new Set();
      let score = 0;
      let ok = true;
      for (let i = 0; i < len; i++)
        if (mask & (1 << i)) {
          for (let j = i; j < i + 3; j++) {
            if (busy.has(j)) ok = false;
            busy.add(j);
          }
          score += i + 1;
        }
      if (ok) optimum = Math.max(optimum, score);
    }
    let result = plan(floor);
    assert.equal(result.score, optimum);
    assert.equal(result.status, "最优");
  }
});
