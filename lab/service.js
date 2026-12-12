import { Floor, Teams } from "../planning/floor.js";
import { Book, compare, utilization } from "../scenarios/book.js";
let floor, book;
async function apply({ op, id, other, revision, value, name }) {
  if (op === "open") {
    const next = new Floor(value);
    const current = new Book(next);
    floor = next;
    book = current;
    return { floor: floor.source, list: book.list() };
  }
  if (op === "detail") return floor.registry.window(id, value);
  if (op === "inspect") {
    const row = book.get(id);
    let teams = new Teams(floor, row.settings);
    let inspection = teams.inspect(value.task, value.start);
    const report = teams.ability(floor.people.get(value.person), inspection);
    return {
      inspection,
      reasons: inspection.skills.map((s) =>
        floor.registry.explain(s.skill, report),
      ),
    };
  }
  if (op === "compare") {
    let left = book.get(id),
      right = book.get(other);
    return {
      delta: compare(left.result, right.result),
      usage: utilization(floor, right.result.slots),
    };
  }
  if (op === "release") return book.release(id, revision);
  if (op === "fork") book.fork(other, id, name);
  else if (op === "import") book.import(id, value);
  else if (op === "drop") {
    book.drop(id, revision);
    id = "BASE";
  } else if (op === "undo") book.undo(id, revision);
  else if (op === "pin") book.pin(id, revision, value);
  else if (op === "revise") book.revise(id, revision, value);
  else if (op !== "read") throw Error("无对应操作");
  return { row: book.get(id), list: book.list() };
}
self.onmessage = async ({ data }) => {
  try {
    postMessage({ seq: data.seq, value: await apply(data) });
  } catch (error) {
    postMessage({ seq: data.seq, error: error.message });
  }
};
