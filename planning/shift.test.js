import test from "node:test";
import assert from "node:assert/strict";
import { shop } from "../scenarios/example.js";
import { Book } from "../scenarios/book.js";
import { Floor, Teams } from "./floor.js";
import { plan, audit } from "./search.js";
test("依赖链的时间边界以实际安排为准，后继不能同格开工", () => {
  let data = shop();
  let job = data.orders.find((j) => j.id === "JC");
  job.release = 3;
  job.due = 5;
  let floor = new Floor(data);
  let result = plan(floor);
  assert.equal(result.status, "最优");
  assert.ok(result.slots.some((s) => s.task === "JA"));
  assert.ok(!result.slots.some((s) => s.task === "JC"));
  assert.ok(!result.slots.some((s) => s.task === "JD"));
  let sign = result.issues.find((r) => r.id === "JC");
  assert.ok(sign.alternatives.length > 0);
  for (let problem of sign.alternatives) {
    assert.ok(problem.causes.some((c) => c.kind === "前序" && c.id === "JA"));
  }
  job.due = 6;
  let recovered = plan(new Floor(data));
  let second = recovered.slots.find((s) => s.task === "JC");
  assert.equal(second.start, 4);
  assert.equal(second.end, 6);
  assert.equal(recovered.score, 55);
});
test("互相兼容的两份锁，在加第三项时检查全体资源", () => {
  let floor = new Floor(shop());
  let first = { task: "JA", start: 0, machine: "M2", crew: ["LI", "HE"] };
  let second = { task: "JB", start: 0, machine: "M1", crew: ["WU"] };
  let third = { task: "JG", start: 4, machine: "D1", crew: ["MA"] };
  let pins = [first, second, third];
  let result = plan(floor, { pins });
  assert.equal(result.score, 31);
  assert.equal(result.slots.find((s) => s.task === "JC").end, 8);
  assert.deepEqual(result.issues.map((r) => r.id), ["JD", "JE"]);
  for (let pin of pins) {
    let selected = result.slots.find((s) => s.task === pin.task);
    assert.equal(selected.start, pin.start);
    assert.equal(selected.machine, pin.machine);
    assert.deepEqual(selected.crew, pin.crew);
  }
  let delayed = { ...third, start: 6 };
  let later = plan(floor, { pins: [first, second, delayed] });
  assert.equal(later.score, 55);
  assert.equal(later.slots.find((s) => s.task === "JC").end, 6);
  assert.equal(later.slots.find((s) => s.task === "JD").start, 6);
  assert.throws(() => audit(floor, { pins: [delayed] }, result.slots), /锁定/);
  let conflict = { task: "JC", start: 4, machine: "D1", crew: ["HE"] };
  let impossible = plan(floor, { pins: [...pins, conflict] });
  assert.equal(impossible.score, null);
  assert.equal(impossible.status, "锁定不可行");
  assert.deepEqual(impossible.slots, []);
});
test("证书在中途到期，后半班只能改派仍有效的人", () => {
  let input = shop();
  const worker = input.people.find((p) => p.id === "LI");
  worker.certs.find((c) => c.skill === "TURN").until = 7;
  let floor = new Floor(input);
  let crew = new Teams(floor);
  let later = crew.inspect("JF", 6);
  assert.deepEqual(later.skills[0].eligible, ["WU"]);
  assert.ok(
    later.skills[0].declined
      .find((r) => r.id === "LI")
      .why.join()
      .includes("TURN"),
  );
  assert.deepEqual(crew.inspect("JF", 7).skills[0].eligible, []);
  let config = { blocks: [{ id: "WU", start: 9, end: 10 }] };
  const output = plan(floor, config);
  assert.ok(output.issues.find((r) => r.id === "JF").reason.includes("组合"));
  assert.ok(output.slots.find((r) => r.task === "JA"));
  assert.equal(output.score, 50);
});
test("错误限制和带环的导入不破坏上一份发布单", () => {
  let book = new Book(new Floor(shop()));
  let row = book.fork("BASE", "V1", "可用");
  let archive = book.release("V1", row.revision);
  for (let settings of [
    { blocks: [{ id: "LI", start: 8, end: 7 }] },
    { paused: ["UNKNOWN"] },
    { pins: [{ task: "JA", start: 4, machine: "MISS", crew: ["LI", "HE"] }] },
  ]) {
    assert.throws(() => book.revise("V1", row.revision, settings));
    assert.deepEqual(book.release("V1", row.revision), archive);
  }
  let source = shop();
  source.orders[1].after = ["JG"];
  assert.throws(() => new Floor(source), /循环/);
  assert.deepEqual(book.release("V1", row.revision), archive);
});
