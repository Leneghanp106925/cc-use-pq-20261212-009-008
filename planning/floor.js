import {
  Registry,
  ensure,
  index,
  sorted,
  refs,
  integer,
  title,
  identifier,
} from "../skills/registry.js";
export function overlaps(a, b) {
  return a.start < b.end && b.start < a.end;
}
function calendar(ranges, horizon) {
  ensure(Array.isArray(ranges), "缺开工时间");
  let last = 0;
  for (let row of ranges) {
    integer(row.start, last, horizon - 1);
    integer(row.end, row.start + 1, horizon);
    last = row.end;
  }
}
function available(resource, when, blackout) {
  return (
    resource.windows.some(
      (row) => row.start <= when.start && row.end >= when.end,
    ) && !blackout.some((row) => row.id === resource.id && overlaps(row, when))
  );
}
export class Floor {
  constructor(source) {
    let data = structuredClone(source);
    this.source = data;
    this.id = identifier(data.id);
    this.horizon = integer(data.horizon, 1, 96);
    this.registry = new Registry(data.skills);
    this.people = index(data.people, "员工");
    this.machines = index(data.machines, "设备");
    this.orders = index(data.orders, "工序");
    ensure(this.orders.size <= 18, "单次试排至多18道工序");
    this.resources = index([...data.people, ...data.machines], "资源");
    for (let r of this.resources.values()) {
      title(r.name);
      calendar(r.windows, this.horizon);
    }
    for (let worker of this.people.values())
      this.registry.rate(worker.certs, 0, 1);
    for (let m of this.machines.values()) {
      refs(m.tools, this.registry.nodes);
      ensure(m.tools.length, "设备缺工艺");
    }
    for (let task of this.orders.values()) {
      title(task.name);
      refs(task.after, this.orders);
      this.registry.get(task.tool);
      refs(task.roles, this.registry.nodes);
      integer(task.roles.length, 1, 3);
      integer(task.duration, 1, this.horizon);
      integer(task.release, 0, this.horizon - task.duration);
      integer(task.due, task.release + task.duration, this.horizon);
      integer(task.value, 1, 100);
    }
    this.sequence = sorted(this.orders, (t) => t.after);
  }
  settings({ blocks = [], paused = [], pins = [] } = {}) {
    refs(paused, this.registry.nodes);
    for (let b of blocks) {
      ensure(this.resources.has(b.id), "停用资源不存在");
      calendar([b], this.horizon);
    }
    let seen = new Set();
    for (let p of pins) {
      ensure(this.orders.has(p.task) && !seen.has(p.task), "固定工序重复或未知");
      seen.add(p.task);
      integer(p.start, 0, this.horizon - 1);
      ensure(this.machines.has(p.machine), "机位不存在");
      refs(p.crew, this.people);
      ensure(p.crew.length === this.orders.get(p.task).roles.length, "人员不齐");
    }
    return structuredClone({ blocks, paused, pins });
  }
}
export class Teams {
  constructor(floor, settings) {
    this.floor = floor;
    this.config = floor.settings(settings);
    this.checked = new Map();
  }
  ability(person, period) {
    const key = person.id + "@" + period.start + "-" + period.end;
    if (!this.checked.has(key))
      this.checked.set(
        key,
        this.floor.registry.rate(
          person.certs,
          period.start,
          period.end,
          this.config.paused,
        ),
      );
    return this.checked.get(key);
  }
  inspect(id, start) {
    const task = ensure(this.floor.orders.get(id), "工序不存在");
    integer(start, task.release, task.due - task.duration);
    const period = { start, end: start + task.duration };
    let staff = [...this.floor.people.values()];
    const skills = task.roles.map((skill) => {
      let eligible = [],
        declined = [];
      for (let worker of staff) {
        if (!available(worker, period, this.config.blocks)) {
          declined.push({ id: worker.id, why: ["非完整出勤"] });
          continue;
        }
        let rating = this.ability(worker, period).get(skill);
        if (rating.ok) eligible.push(worker.id);
        else declined.push({ id: worker.id, why: rating.missing });
      }
      return { skill, eligible, declined };
    });
    let machines = [],
      excluded = [];
    for (let machine of this.floor.machines.values()) {
      if (!machine.tools.includes(task.tool))
        excluded.push({ id: machine.id, why: "机型不符" });
      else if (!available(machine, period, this.config.blocks))
        excluded.push({ id: machine.id, why: "停机或班段不完整" });
      else machines.push(machine.id);
    }
    return { task: id, skills, machines, excluded, ...period };
  }
  *crews(rows, prefix = []) {
    if (prefix.length === rows.length) {
      yield prefix;
      return;
    }
    for (let id of rows[prefix.length].eligible) {
      if (!prefix.includes(id)) yield* this.crews(rows, prefix.concat(id));
    }
  }
  *options(id) {
    const task = this.floor.orders.get(id);
    let pinned = this.config.pins.find((p) => p.task === id);
    for (let start = task.release; start + task.duration <= task.due; start++) {
      if (pinned && start !== pinned.start) continue;
      let inspection = this.inspect(id, start);
      for (let machine of inspection.machines) {
        if (pinned && pinned.machine !== machine) continue;
        for (let crew of this.crews(inspection.skills)) {
          if (pinned && crew.some((v, i) => v !== pinned.crew[i])) continue;
          yield { task: id, start, end: inspection.end, machine, crew };
        }
      }
    }
  }
}
