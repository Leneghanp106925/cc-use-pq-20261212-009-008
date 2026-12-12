export function show({
  root,
  row,
  list,
  data,
  el,
  btn,
  send,
  options,
  labeled,
  guard,
  save,
  request,
  valid,
}) {
  let base = row.id === "BASE";
  const act = (op, value) =>
    send({ op, id: row.id, revision: row.revision, value });
  const update = (edit) => {
    let copy = structuredClone(row.settings);
    edit(copy);
    return act("revise", copy);
  };
  const top = el("div", undefined, "row");
  const selection = labeled(top, "当前方案", options(list, row.id));
  selection.onchange = guard(() => send({ op: "read", id: selection.value }));
  const name = labeled(top, "新方案名", el("input"));
  name.placeholder = "例如 周二试产";
  const proposed = () => {
    let i = 1;
    while (list.some((r) => r.id === "V" + i)) i++;
    return "V" + i;
  };
  top.append(
    btn("另存试排", () =>
      send({ op: "fork", id: proposed(), name: name.value, other: row.id }),
    ),
  );
  root.append(top);
  const result = row.result;
  root.append(
    el("h2", row.name + " · " + result.status + " · " + (result.score ?? "—")),
  );
  root.append(
    el(
      "small",
      "已检查 " + result.visited + " 个分支位置 · 第 " + row.revision + " 版",
    ),
  );
  const actions = el("div", undefined, "row");
  let file = labeled(actions, "读入限制或排班单", el("input"));
  file.type = "file";
  file.accept = ".json";
  file.onchange = guard(async () => {
    let value = JSON.parse(await file.files[0].text());
    if (valid()) await send({ op: "import", id: proposed(), value });
  });
  actions.append(
    btn("保存限制", () =>
      save(
        {
          schema: "cell-1",
          source: data.id,
          name: row.name,
          settings: row.settings,
        },
        row.id,
      ),
    ),
  );
  if (result.score !== null)
    actions.append(
      btn("下载排班单", async () => {
        const release = await request({
          op: "release",
          id: row.id,
          revision: row.revision,
        });
        if (valid()) save(release, "班表-" + row.id);
      }),
    );
  if (!base) {
    actions.append(btn("移除这一份", () => act("drop")));
    if (row.history.length) actions.append(btn("撤销调整", () => act("undo")));
  }
  root.append(actions);
  if (!base) {
    const form = el("form");
    form.onsubmit = (e) => e.preventDefault();
    const skill = labeled(form, "能力项", options(data.skills));
    form.append(btn("暂停资格", () => update((s) => s.paused.push(skill.value))));
    const resource = labeled(
      form,
      "人或设备",
      options([...data.people, ...data.machines]),
    );
    function num(caption, value) {
      let n = labeled(form, caption, el("input"));
      n.type = "number";
      n.min = 0;
      n.max = data.horizon;
      n.value = value;
      return n;
    }
    let a = num("从时格", 0),
      b = num("到时格", data.horizon);
    form.append(
      btn("停用这段", () =>
        update((s) =>
          s.blocks.push({
            id: resource.value,
            start: a.valueAsNumber,
            end: b.valueAsNumber,
          }),
        ),
      ),
    );
    root.append(form);
    let active = el("div", undefined, "row");
    for (let [kind, caption] of [
      ["blocks", (v) => v.id + " " + v.start + "–" + v.end],
      ["paused", (v) => v],
      ["pins", (v) => "锁定 " + v.task],
    ]) {
      row.settings[kind].forEach((v, i) =>
        active.append(
          btn("解除 " + caption(v), () => update((s) => s[kind].splice(i, 1))),
        ),
      );
    }
    root.append(active);
  }
  const jobs = new Map(data.orders.map((job) => [job.id, job]));
  let grid = el("div", undefined, "tiles");
  for (let slot of result.slots.slice().sort((a, b) => a.start - b.start)) {
    let task = jobs.get(slot.task);
    let card = el("article");
    card.dataset.job = task.id;
    card.append(
      el("h3", task.id + " " + task.name),
      el("b", slot.start + "–" + slot.end + " · " + slot.machine),
    );
    task.roles.forEach((role, i) =>
      card.append(el("p", role + " / " + slot.crew[i])),
    );
    card.append(
      el(
        "small",
        "价值 " + task.value + "　前序 " + (task.after.join("、") || "无"),
      ),
    );
    if (!base && !row.settings.pins.some((r) => r.task === task.id))
      card.append(btn("锁定 " + task.id, () => act("pin", task.id)));
    grid.append(card);
  }
  root.append(grid);
  for (let problem of result.issues) {
    let note = el("aside");
    note.dataset.problem = problem.id;
    note.append(
      el("b", problem.id + " · " + jobs.get(problem.id).name),
      el("p", problem.reason),
    );
    if (problem.alternatives.length) {
      let details = el("details");
      details.append(el("summary", "查看不同冲突组合"));
      for (let { slot, causes } of problem.alternatives) {
        let reason = causes
          .map((c) => c.kind + " " + c.id + (c.by ? " / " + c.by : ""))
          .join("、");
        details.append(
          el(
            "p",
            slot.start +
              "–" +
              slot.end +
              " " +
              slot.machine +
              " " +
              slot.crew.join("、") +
              "　" +
              (reason || "本段无直接冲突"),
          ),
        );
      }
      note.append(details);
    }
    root.append(note);
  }
}
