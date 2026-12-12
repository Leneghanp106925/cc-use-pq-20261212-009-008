export function ensure(value, message) {
  if (!value) throw new Error(message);
  return value;
}
export function integer(n, min, max) {
  ensure(
    Number.isInteger(n) && n >= min && n <= max,
    "整数范围 " + min + " 至 " + max,
  );
  return n;
}
export function identifier(key) {
  ensure(
    typeof key === "string" && /^[A-Z][A-Z0-9-]{0,31}$/.test(key),
    "代号无效",
  );
  return key;
}
export function title(name) {
  ensure(
    typeof name === "string" && name.trim() && name.length <= 64,
    "名称无效",
  );
  return name.trim();
}
export function index(items, kind) {
  ensure(
    Array.isArray(items) && items.length && items.length <= 2000,
    kind + "数量异常",
  );
  const map = new Map();
  for (let item of items) {
    let id = identifier(item.id);
    ensure(!map.has(id), kind + "重复 " + id);
    map.set(id, item);
  }
  return map;
}
export function refs(ids, map) {
  ensure(
    Array.isArray(ids) && new Set(ids).size === ids.length,
    "引用列表不正确",
  );
  for (let id of ids) ensure(map.has(id), "未知代号 " + id);
  return ids;
}
export function sorted(map, edges) {
  const order = [],
    done = new Set(),
    trail = [];
  function visit(id) {
    if (done.has(id)) return;
    const loop = trail.indexOf(id);
    ensure(loop < 0, "循环依赖 " + trail.slice(loop).concat(id).join(" → "));
    trail.push(id);
    for (let parent of edges(map.get(id))) visit(parent);
    trail.pop();
    done.add(id);
    order.push(id);
  }
  for (let id of map.keys()) visit(id);
  return order;
}
export class Registry {
  constructor(records) {
    this.nodes = index(structuredClone(records), "技能");
    this.users = new Map([...this.nodes.keys()].map((id) => [id, []]));
    for (let node of this.nodes.values()) {
      title(node.name);
      refs(node.all, this.nodes);
      refs(node.any, this.nodes);
      ensure(
        node.direct || node.all.length + node.any.length,
        "无判据 " + node.id,
      );
      for (let parent of this.dependencies(node.id))
        this.users.get(parent).push(node.id);
    }
    this.order = sorted(this.nodes, (node) => this.dependencies(node.id));
  }
  get(id) {
    return ensure(this.nodes.get(id), "未知技能 " + id);
  }
  dependencies(id) {
    let node = this.get(id);
    return [...new Set([...node.all, ...node.any])];
  }
  window(id, depth = 1) {
    integer(depth, 0, 4);
    let result = [],
      visited = new Set([id]),
      queue = [[id, 0]];
    for (let [key, level] of queue) {
      const row = this.get(key);
      const usedBy = this.users.get(key);
      result.push({ ...row, level, usedBy });
      if (level === depth) continue;
      for (let next of [...this.dependencies(key), ...usedBy]) {
        if (visited.has(next)) continue;
        visited.add(next);
        queue.push([next, level + 1]);
      }
    }
    return structuredClone(result);
  }
  rate(certificates, start, end, blocked = []) {
    integer(start, 0, 95);
    integer(end, start + 1, 96);
    refs(blocked, this.nodes);
    let valid = new Set();
    for (let c of certificates) {
      let node = this.get(c.skill);
      ensure(node.direct, "组合能力不可直接发证 " + node.id);
      integer(c.from, 0, 95);
      integer(c.until, c.from + 1, 96);
      if (c.from <= start && c.until >= end) valid.add(c.skill);
    }
    let results = new Map();
    for (let id of this.order) {
      let node = this.nodes.get(id);
      let missing = [];
      if (blocked.includes(id)) missing.push("暂停使用");
      if (node.direct && !valid.has(id)) missing.push("缺覆盖全程的证书");
      let mandatory = node.all.filter((k) => !results.get(k).ok);
      if (mandatory.length) missing.push("未满足 " + mandatory.join("、"));
      let options = node.any.filter((k) => results.get(k).ok);
      if (node.any.length && !options.length)
        missing.push("可替代项均不可用 " + node.any.join("、"));
      results.set(id, { ok: missing.length === 0, missing, options });
    }
    return results;
  }
  explain(id, ratings) {
    let seen = new Set();
    let walk = (key) => {
      if (seen.has(key)) return [];
      seen.add(key);
      let r = ratings.get(key);
      let children = this.dependencies(key).filter((k) => !ratings.get(k).ok);
      return [
        { id: key, name: this.get(key).name, ...r },
        ...(!r.ok ? children.flatMap(walk) : []),
      ];
    };
    return walk(id);
  }
}
