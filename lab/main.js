const get = (id) => document.getElementById(id);
const pending = new Map();
let worker,
  seq = 0,
  epoch = 0,
  init,
  summary,
  data,
  active = "BASE",
  version = 0;
function el(tag, caption, cls) {
  let obj = document.createElement(tag);
  if (caption !== undefined) obj.textContent = caption;
  if (cls) obj.className = cls;
  return obj;
}
function say(message) {
  get("notice").textContent = message;
}
function guard(callback) {
  return async (...args) => {
    const expected = epoch;
    try {
      await callback(...args);
    } catch (error) {
      if (epoch === expected) say(error.message);
    }
  };
}
function btn(name, handler) {
  let obj = el("button", name);
  obj.type = "button";
  obj.onclick = guard(handler);
  return obj;
}
function options(rows, chosen) {
  let obj = el("select");
  for (let r of rows) obj.add(new Option(r.id + " · " + r.name, r.id));
  if (chosen) obj.value = chosen;
  return obj;
}
function labeled(parent, name, field) {
  const node = el("label", name);
  node.append(field);
  parent.append(node);
  return field;
}
function request(payload) {
  if (!worker) {
    worker = new Worker("/lab/service.js", { type: "module" });
    worker.onmessage = ({ data }) => {
      const item = pending.get(data.seq);
      pending.delete(data.seq);
      if (data.error) item.reject(Error(data.error));
      else item.resolve(data.value);
    };
    worker.onerror = () => {
      worker.terminate();
      worker = null;
      for (let item of pending.values())
        item.reject(Error("试排进程中断，须重新载入资料"));
      pending.clear();
      init = null;
      active = "BASE";
    };
  }
  return new Promise((resolve, reject) => {
    pending.set(++seq, { resolve, reject });
    worker.postMessage({ ...payload, seq });
  });
}
async function load(value) {
  const state = await request({ op: "open", value });
  data = state.floor;
  active = "BASE";
  summary = {
    id: data.id,
    skills: data.skills,
    orders: data.orders,
    summary: state.list[0],
  };
  get("site").textContent = summary.id;
}
async function ensure() {
  if (!init)
    init = fetch("/floor")
      .then((r) => r.json())
      .then(load)
      .catch((e) => {
        init = null;
        throw e;
      });
  await init;
}
function save(value, name) {
  let link = el("a");
  link.download = name + ".json";
  link.href = URL.createObjectURL(
    new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }),
  );
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
}
function directory(root, valid) {
  const input = el("input");
  input.type = "search";
  labeled(root, "查能力名称或代号", input);
  const list = el("div", undefined, "tiles");
  const info = el("div");
  const show = () => {
    list.replaceChildren();
    let term = input.value.trim().toUpperCase();
    let rows = summary.skills.filter((row) =>
      (row.id + " " + row.name).toUpperCase().includes(term),
    );
    for (let row of rows)
      list.append(
        btn(row.id + " · " + row.name, async () => {
          let ticket = ++version;
          const mod = await import("./detail.js");
          await ensure();
          if (valid() && ticket === version)
            await mod.draw(row.id, {
              el,
              btn,
              request,
              info,
              valid: () => valid() && ticket === version,
            });
        }),
      );
    if (!rows.length) list.append(el("p", "未找到"));
  };
  input.oninput = () => {
    version++;
    info.replaceChildren();
    show();
  };
  show();
  root.append(el("h2", "工艺能力 " + summary.skills.length + " 项"), info, list);
}
const panels = {
  plan: () => import("./schedule.js"),
  compare: () => import("./compare.js"),
  verify: () => import("./eligibility.js"),
};
async function open(name) {
  let current = ++epoch;
  const valid = () => epoch === current;
  say("");
  let root = el("div");
  root.dataset.view = name;
  for (let button of document.querySelectorAll("nav button"))
    button.setAttribute("aria-pressed", button.id === name);
  try {
    if (name === "catalog") directory(root, valid);
    else {
      const [mod] = await Promise.all([panels[name](), ensure()]);
      if (!valid()) return;
      const result = await request({ op: "read", id: active });
      if (!valid()) return;
      const send = async (action) => {
        const answer = await request(action);
        if (valid()) {
          active = answer.row.id;
          await open(name);
        }
      };
      await mod.show({
        el,
        btn,
        send,
        save,
        data,
        root,
        request,
        options,
        labeled,
        guard,
        valid,
        ...result,
      });
    }
    if (valid()) get("panel").replaceChildren(root);
  } catch (error) {
    if (valid()) say(error.message);
  }
}
for (let button of document.querySelectorAll("nav button")) {
  button.disabled = true;
  button.onclick = () => open(button.id);
}
get("file").onchange = guard(async (e) => {
  let file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  let text = await file.text();
  await ensure();
  await load(JSON.parse(text));
  await open("catalog");
});
get("sample").onclick = guard(async () => {
  await ensure();
  save(data, data.id);
});
summary = await fetch("/catalog").then((r) => r.json());
get("site").textContent = summary.id;
for (let b of document.querySelectorAll("nav button")) b.disabled = false;
await open("catalog");
