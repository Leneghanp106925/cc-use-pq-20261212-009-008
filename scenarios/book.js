import { title, ensure, identifier, integer } from "../skills/registry.js";
import { plan, audit, sameSlot } from "../planning/search.js";
const copy = structuredClone;
export function compare(left, right) {
  let a = new Map(left.slots.map((row) => [row.task, row]));
  let b = new Map(right.slots.map((row) => [row.task, row]));
  let changes = [];
  for (let task of new Set([...a.keys(), ...b.keys()])) {
    const prior = a.get(task);
    const current = b.get(task);
    if (!prior || !current || !sameSlot(prior, current)) {
      changes.push({
        task,
        prior,
        current,
        change: !prior ? "新增" : !current ? "撤出" : "调整",
      });
    }
  }
  return {
    left: left.status,
    right: right.status,
    delta:
      left.score === null || right.score === null
        ? null
        : right.score - left.score,
    changes,
  };
}
export function utilization(floor, slots) {
  const rows = new Map();
  for (let res of floor.resources.values()) {
    rows.set(res.id, {
      id: res.id,
      name: res.name,
      scheduled: 0,
      available: res.windows.reduce((n, w) => n + w.end - w.start, 0),
      timeline: [],
    });
  }
  for (let slot of slots) {
    for (let key of [slot.machine, ...slot.crew]) {
      const item = rows.get(key);
      item.scheduled += slot.end - slot.start;
      item.timeline.push({ task: slot.task, start: slot.start, end: slot.end });
    }
  }
  for (let row of rows.values()) row.timeline.sort((a, b) => a.start - b.start);
  return [...rows.values()];
}
export class Book {
  constructor(floor) {
    this.floor = floor;
    this.entries = new Map();
    this.serial = 0;
    this.add("BASE", "原班组", {});
  }
  get(id) {
    return copy(ensure(this.entries.get(id), "方案不存在"));
  }
  add(id, name, config) {
    identifier(id);
    ensure(!this.entries.has(id), "方案代号重复");
    ensure(this.entries.size < 20, "请先归档不用的方案");
    const settings = this.floor.settings(config);
    const result = plan(this.floor, settings);
    this.entries.set(id, {
      id,
      name: title(name),
      settings,
      result,
      revision: ++this.serial,
      history: [],
    });
    return this.get(id);
  }
  fork(from, id, name) {
    return this.add(id, name, this.get(from).settings);
  }
  revise(id, revision, settings) {
    const row = this.get(id);
    ensure(id !== "BASE", "基准方案只读");
    ensure(row.revision === revision, "方案已被修改");
    const safe = this.floor.settings(settings);
    const result = plan(this.floor, safe);
    row.history.push(row.settings);
    if (row.history.length > 20) row.history.shift();
    row.settings = safe;
    row.result = result;
    row.revision = ++this.serial;
    this.entries.set(id, row);
    return this.get(id);
  }
  undo(id, revision) {
    const row = this.get(id);
    ensure(row.revision === revision, "方案已被修改");
    ensure(row.history.length, "没有可撤销调整");
    row.settings = row.history.pop();
    row.result = plan(this.floor, row.settings);
    row.revision = ++this.serial;
    this.entries.set(id, row);
    return this.get(id);
  }
  pin(id, revision, task) {
    let row = this.get(id);
    const actual = ensure(
      row.result.slots.find((s) => s.task === task),
      "未排入该工序",
    );
    row.settings.pins = row.settings.pins
      .filter((s) => s.task !== task)
      .concat(actual);
    return this.revise(id, revision, row.settings);
  }
  archive(id) {
    const row = this.get(id);
    return {
      schema: "cell-1",
      source: this.floor.id,
      name: row.name,
      settings: row.settings,
    };
  }
  import(id, data) {
    ensure(
      data?.schema === "cell-1" && data.source === this.floor.id,
      "车间版本不符",
    );
    ensure(
      data.settings &&
        Array.isArray(data.settings.blocks) &&
        Array.isArray(data.settings.paused) &&
        Array.isArray(data.settings.pins),
      "方案缺少限制",
    );
    return this.add(id, data.name, data.settings);
  }
  release(id, revision) {
    let row = this.get(id);
    ensure(row.revision === revision, "方案已被修改");
    ensure(row.result.score !== null, "方案没有可行排程");
    const score = audit(this.floor, row.settings, row.result.slots);
    return {
      ...this.archive(id),
      revision,
      score,
      slots: row.result.slots,
      unplanned: row.result.issues.map((r) => r.id),
      result: row.result.status,
    };
  }
  drop(id, revision) {
    ensure(id !== "BASE" && this.get(id).revision === revision, "不可移除");
    this.entries.delete(id);
  }
  list() {
    return [...this.entries.values()].map(({ id, name, revision, result }) => ({
      id,
      name,
      revision,
      status: result.status,
      score: result.score,
    }));
  }
}
