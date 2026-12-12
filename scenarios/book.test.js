import test from "node:test";
import assert from "node:assert/strict";
import { Book, compare, utilization } from "./book.js";
import { Floor } from "../planning/floor.js";
import { shop } from "./example.js";
const floor = new Floor(shop());
test("锁定与停证互相影响，解除与撤销各保留自己的历史", () => {
  let book = new Book(floor);
  let base = book.get("BASE");
  let draft = book.fork("BASE", "RED", "原线暂停");
  let pin = book.pin("RED", draft.revision, "JA");
  assert.equal(pin.settings.pins.length, 1);
  pin.settings.paused.push("OLD");
  let stopped = book.revise("RED", pin.revision, pin.settings);
  assert.equal(stopped.result.status, "锁定不可行");
  assert.equal(compare(base.result, stopped.result).delta, null);
  assert.throws(() => book.release("RED", stopped.revision), /没有可行/);
  stopped.settings.pins = [];
  let adjusted = book.revise("RED", stopped.revision, stopped.settings);
  assert.equal(adjusted.result.score, 40);
  const diff = compare(base.result, adjusted.result);
  assert.equal(diff.delta, -15);
  assert.equal(diff.changes.find((c) => c.task === "JE").change, "撤出");
  assert.equal(diff.changes.find((c) => c.task === "JA").change, "调整");
  assert.equal(
    compare(adjusted.result, base.result).changes.find((c) => c.task === "JE")
      .change,
    "新增",
  );
  let report = book.release("RED", adjusted.revision);
  assert.equal(report.score, 40);
  assert.equal(report.slots.length, 5);
  assert.deepEqual(report.unplanned, ["JE", "JG"]);
  let prior = book.undo("RED", adjusted.revision);
  assert.equal(prior.result.status, "锁定不可行");
  prior = book.undo("RED", prior.revision);
  assert.equal(prior.result.score, 55);
  assert.deepEqual(prior.settings.paused, []);
  assert.equal(prior.settings.pins[0].task, "JA");
  assert.deepEqual(book.get("BASE"), base);
  assert.throws(() => book.undo("RED", stopped.revision), /修改/);
});
test("导入仅依据限制，修改外部返回值不能污染内部方案", () => {
  let book = new Book(floor);
  let draft = book.add("TEST", "本周", { paused: ["FIT"] });
  assert.equal(draft.result.score, 31);
  let file = book.release("TEST", draft.revision);
  file.slots[0].start = 15;
  file.score = 99;
  file.unplanned = [];
  let copy = book.import("COPY", file);
  assert.equal(copy.result.score, 31);
  assert.deepEqual(copy.result.slots, draft.result.slots);
  copy.settings.paused = [];
  assert.deepEqual(book.get("COPY").settings.paused, ["FIT"]);
  assert.equal(book.get("TEST").result.slots[0].start, 0);
  let other = book.archive("COPY");
  other.source = "EAST";
  assert.throws(() => book.import("BLUE", other), /版本/);
  assert.throws(() => book.import("BLUE", { ...file, settings: {} }), /缺少/);
  assert.equal(book.list().length, 3);
  assert.throws(() => book.import("COPY", file), /重复/);
});
test("故障窗口分支与原分支隔离，导出对照实际占用", () => {
  let book = new Book(floor);
  const block = { id: "M2", start: 0, end: 4 };
  let original = book.add("LATE", "检修", { blocks: [block] });
  let copied = book.fork("LATE", "CHILD", "复工");
  let resumed = book.revise("CHILD", copied.revision, { blocks: [] });
  assert.ok(original.result.score < resumed.result.score);
  assert.deepEqual(book.get("LATE").settings.blocks, [block]);
  let usage = utilization(floor, resumed.result.slots);
  assert.equal(usage.length, 9);
  const sign = usage.find((r) => r.id === "D1");
  assert.equal(sign.scheduled, 7);
  assert.equal(sign.available, 16);
  assert.equal(sign.timeline.length, 3);
  assert.deepEqual(
    sign.timeline.map((e) => e.start),
    [4, 6, 10],
  );
  for (let r of usage) {
    assert.ok(r.scheduled <= r.available);
    for (let i = 1; i < r.timeline.length; i++) {
      assert.ok(r.timeline[i].start >= r.timeline[i - 1].end);
    }
  }
});
test("旧窗口不得覆写，移除后再用同名也不复用旧版号", () => {
  let book = new Book(floor);
  let original = book.fork("BASE", "A", "甲");
  let updated = book.revise("A", original.revision, { paused: ["CNC"] });
  assert.throws(() => book.revise("A", original.revision, {}), /修改/);
  assert.throws(() => book.drop("A", original.revision), /移除/);
  assert.throws(() => book.release("A", original.revision), /修改/);
  assert.throws(() => book.pin("A", updated.revision, "JA"), /未排入/);
  assert.throws(() => book.revise("BASE", 1, {}), /只读/);
  assert.throws(() => book.drop("BASE", 1), /移除/);
  book.drop("A", updated.revision);
  assert.equal(book.list().length, 1);
  let replacement = book.fork("BASE", "A", "乙");
  assert.ok(replacement.revision > updated.revision);
  assert.throws(() => book.undo("A", replacement.revision), /没有/);
  assert.throws(() => book.revise("A", updated.revision, {}), /修改/);
  assert.equal(book.get("A").name, "乙");
});
