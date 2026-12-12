export async function show({
  root,
  row,
  list,
  data,
  el,
  options,
  request,
  labeled,
  guard,
}) {
  let bar = el("div", undefined, "row");
  let from = labeled(bar, "参照", options(list, "BASE"));
  let to = labeled(bar, "对比", options(list, row.id));
  let report = el("div");
  root.append(bar, report);
  let seq = 0;
  const describe = (s) =>
    s
      ? s.start + "–" + s.end + " " + s.machine + " " + s.crew.join("、")
      : "未排";
  async function run() {
    let expected = ++seq;
    let { delta, usage } = await request({
      op: "compare",
      id: from.value,
      other: to.value,
    });
    if (expected !== seq) return;
    report.replaceChildren(
      el(
        "h2",
        delta.delta === null ? "未取得两份可行排程" : "价值差 " + delta.delta,
      ),
    );
    if (delta.delta === null) return;
    for (let change of delta.changes) {
      let box = el("article");
      box.append(
        el("b", change.task + " " + change.change),
        el("p", describe(change.prior) + " → " + describe(change.current)),
      );
      report.append(box);
    }
    if (!delta.changes.length) report.append(el("p", "人员与机位安排一致"));
    report.append(el("h3", "对比方案占用 / 原开放时格"));
    for (let r of usage) {
      let line = el("div", undefined, "bar");
      for (let piece of r.timeline) {
        let block = el("span", piece.task);
        block.style.left = (100 * piece.start) / data.horizon + "%";
        block.style.width =
          (100 * (piece.end - piece.start)) / data.horizon + "%";
        block.title = piece.task + " " + piece.start + "–" + piece.end;
        line.append(block);
      }
      report.append(
        el("p", r.name + " " + r.scheduled + " / " + r.available),
        line,
      );
    }
  }
  from.onchange = to.onchange = guard(run);
  await run();
}
