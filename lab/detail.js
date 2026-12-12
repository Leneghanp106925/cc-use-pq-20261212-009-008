export async function draw(key, { el, btn, info, request, valid }) {
  let seq = 0;
  async function visit(id) {
    let ticket = ++seq;
    const nodes = await request({ op: "detail", id, value: 1 });
    if (!valid() || ticket !== seq) return;
    const [center] = nodes;
    const names = new Map(nodes.map((n) => [n.id, n.name]));
    const panel = el("article");
    panel.dataset.skill = id;
    panel.append(
      el("h2", id + " " + center.name),
      el("p", center.direct ? "需要本人证书" : "由现有能力组合"),
    );
    for (let [caption, keys] of [
      ["同时满足", center.all],
      ["满足任一", center.any],
      ["可继续承担", center.usedBy],
    ]) {
      if (!keys.length) continue;
      let row = el("div", undefined, "row");
      row.append(el("b", caption + " →"));
      for (let next of keys) row.append(btn(names.get(next), () => visit(next)));
      panel.append(row);
    }
    info.replaceChildren(panel);
    panel.scrollIntoView({ block: "nearest" });
  }
  await visit(key);
}
