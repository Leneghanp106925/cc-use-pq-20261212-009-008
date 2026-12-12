export async function show({
  root,
  row,
  list,
  data,
  el,
  guard,
  labeled,
  options,
  request,
}) {
  let form = el("div", undefined, "row");
  let selected = labeled(form, "方案", options(list, row.id));
  let job = labeled(form, "工序", options(data.orders));
  let when = labeled(form, "开工格", el("select"));
  let person = labeled(form, "追问个人资格", options(data.people));
  let result = el("section");
  let seq = 0;
  root.append(form, result);
  function reset() {
    const task = data.orders.find((t) => t.id === job.value);
    when.replaceChildren();
    for (let i = task.release; i + task.duration <= task.due; i++)
      when.add(new Option(i + "–" + (i + task.duration), String(i)));
  }
  async function update() {
    let expected = ++seq;
    let { inspection, reasons } = await request({
      op: "inspect",
      id: selected.value,
      value: { task: job.value, start: +when.value, person: person.value },
    });
    if (seq !== expected) return;
    result.replaceChildren(
      el("h2", "机位 " + (inspection.machines.join("、") || "无")),
    );
    for (let row of inspection.excluded)
      result.append(el("small", row.id + " " + row.why + " "));
    for (let [i, role] of inspection.skills.entries()) {
      let card = el("article");
      card.append(
        el("b", role.skill + " 可到岗 " + (role.eligible.join("、") || "无")),
      );
      for (let r of role.declined)
        card.append(el("p", r.id + " " + r.why.join(" / ")));
      card.append(el("h3", person.value + " 的资格依据"));
      for (let rule of reasons[i]) {
        card.append(
          el(
            "div",
            rule.name +
              " " +
              (rule.ok
                ? "满足 " + rule.options.join("、")
                : rule.missing.join("、")),
          ),
        );
      }
      result.append(card);
    }
  }
  selected.onchange = when.onchange = person.onchange = guard(update);
  job.onchange = guard(async () => {
    reset();
    await update();
  });
  reset();
  await update();
}
