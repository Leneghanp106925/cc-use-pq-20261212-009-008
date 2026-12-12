import { ensure, integer } from "../skills/registry.js";
import { Teams, overlaps } from "./floor.js";
export function sameSlot(a, b) {
  return (
    a.task === b.task &&
    a.start === b.start &&
    a.machine === b.machine &&
    a.crew.length === b.crew.length &&
    a.crew.every((v, i) => v === b.crew[i])
  );
}
export function conflict(a, b) {
  if (!overlaps(a, b)) return null;
  if (a.machine === b.machine) return a.machine;
  return a.crew.find((x) => b.crew.includes(x)) || null;
}
function stopReason(task, choice, selected) {
  const causes = [];
  for (let dep of task.after) {
    let actual = selected.get(dep);
    if (!actual || actual.end > choice.start)
      causes.push({ kind: "前序", id: dep });
  }
  for (let other of selected.values()) {
    let resource = conflict(choice, other);
    if (resource) causes.push({ kind: "占用", id: resource, by: other.task });
  }
  return causes;
}
function issue(task, slots, selected) {
  if (!slots.length)
    return {
      id: task.id,
      reason: "没有满足资质和班段的完整人机组合",
      alternatives: [],
    };
  let reasons = new Map();
  for (let slot of slots) {
    let causes = stopReason(task, slot, selected);
    let key = JSON.stringify(causes);
    if (!reasons.has(key)) reasons.set(key, { slot, causes });
  }
  return {
    id: task.id,
    reason: "与当前方案比较",
    alternatives: [...reasons.values()],
  };
}
export function audit(floor, config, schedule) {
  const teams = new Teams(floor, config);
  const chosen = new Map();
  let score = 0;
  ensure(Array.isArray(schedule), "缺排班结果");
  for (let slot of schedule) {
    let task = ensure(floor.orders.get(slot.task), "未知工序");
    ensure(!chosen.has(slot.task), "工序重复");
    ensure(slot.end === slot.start + task.duration, "工时不符");
    const inspection = teams.inspect(task.id, slot.start);
    ensure(inspection.machines.includes(slot.machine), "设备不适用");
    ensure(
      slot.crew.length === task.roles.length &&
        new Set(slot.crew).size === slot.crew.length,
      "同人兼岗或缺岗",
    );
    for (let [i, id] of slot.crew.entries())
      ensure(inspection.skills[i].eligible.includes(id), "不具备岗位资质 " + id);
    chosen.set(slot.task, slot);
    score += task.value;
  }
  for (let pin of teams.config.pins) {
    const actual = chosen.get(pin.task);
    ensure(actual && sameSlot(actual, pin), "未履行锁定 " + pin.task);
  }
  for (let [key, slot] of chosen) {
    let rest = new Map(chosen);
    rest.delete(key);
    ensure(
      !stopReason(floor.orders.get(key), slot, rest).length,
      "前序或资源冲突 " + key,
    );
  }
  return score;
}
export function plan(floor, config = {}, limit = 90000) {
  integer(limit, 1, 1000000);
  const teams = new Teams(floor, config);
  const sequence = floor.sequence;
  const choices = new Map();
  let count = 0;
  for (let id of sequence) {
    const options = [];
    for (let option of teams.options(id)) {
      ensure(++count <= 30000, "备选过多，请收窄工序窗口");
      options.push(option);
    }
    choices.set(id, options);
  }
  let mandatory = new Set();
  function mark(id) {
    if (mandatory.has(id)) return;
    mandatory.add(id);
    floor.orders.get(id).after.forEach(mark);
  }
  for (let pin of teams.config.pins) mark(pin.task);
  const remaining = [0];
  for (let i = sequence.length - 1; i >= 0; i--)
    remaining.unshift(remaining[0] + floor.orders.get(sequence[i]).value);
  const chosen = new Map();
  let best = null,
    visited = 0,
    exhausted = false;
  function visit(i, score) {
    if (best && score + remaining[i] <= best.score) return;
    if (visited >= limit) {
      exhausted = true;
      return;
    }
    visited++;
    if (i === sequence.length) {
      best = { score, slots: [...chosen.values()] };
      return;
    }
    const id = sequence[i];
    const task = floor.orders.get(id);
    if (task.after.every((x) => chosen.has(x))) {
      for (let candidate of choices.get(id)) {
        if (stopReason(task, candidate, chosen).length) continue;
        chosen.set(id, candidate);
        visit(i + 1, score + task.value);
        chosen.delete(id);
        if (exhausted || best?.score === remaining[0]) return;
      }
    }
    if (!mandatory.has(id)) visit(i + 1, score);
  }
  visit(0, 0);
  if (!best)
    return {
      status: exhausted ? "未判定" : "锁定不可行",
      visited,
      slots: [],
      score: null,
      issues: [...mandatory].map((id) =>
        issue(floor.orders.get(id), choices.get(id), new Map()),
      ),
    };
  ensure(audit(floor, teams.config, best.slots) === best.score, "试排分值不符");
  const selected = new Map(best.slots.map((r) => [r.task, r]));
  const issues = sequence
    .filter((id) => !selected.has(id))
    .map((id) => issue(floor.orders.get(id), choices.get(id), selected));
  return { ...best, status: exhausted ? "可行试排" : "最优", issues, visited };
}
