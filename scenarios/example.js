export function shop() {
  const windows = [{ start: 0, end: 16 }];
  const skills = [];
  const add = (id, name, all = [], any = [], direct = false) =>
    skills.push({ id, name, all, any, direct });
  add("SAFE", "车间通识", [], [], true);
  add("OLD", "原线量测", ["SAFE"], [], true);
  add("NEW", "新线量测", ["SAFE"], [], true);
  add("GAUGE", "量测互认", ["SAFE"], ["OLD", "NEW"]);
  add("TURN", "车削操作", ["SAFE"], [], true);
  add("CNC", "数控适配", ["TURN", "GAUGE"]);
  add("SIGN", "质量签字", ["GAUGE"], [], true);
  add("FIT", "装配", ["SAFE"], [], true);
  add("PACK", "装配核对", ["FIT", "GAUGE"]);
  for (let i = 0; i < 60; i++) {
    let skill = "A" + i;
    add(skill, "专项量规 " + (i + 1), ["SAFE"], [], true);
    add("B" + i, "配套检验 " + (i + 1), [skill, "GAUGE"]);
    add("C" + i, "工段复核 " + (i + 1), ["B" + i], ["FIT", "CNC"]);
  }
  const person = (id, name, certs, until = 16) => ({
    id,
    name,
    windows,
    certs: ["SAFE", ...certs].map((skill) => ({ skill, from: 0, until })),
  });
  const people = [
    person("LI", "李师傅", ["OLD", "TURN"]),
    person("HE", "何师傅", ["NEW", "SIGN", "FIT"]),
    person("WU", "吴师傅", ["NEW", "TURN", "FIT"], 10),
    person("MA", "马师傅", ["OLD", "SIGN"]),
    person("HU", "胡师傅", ["FIT"]),
  ];
  const machine = (id, name, tools) => ({ id, name, tools, windows });
  const machines = [
    machine("M1", "原线一号", ["CNC", "TURN"]),
    machine("M2", "新线二号", ["CNC"]),
    machine("D1", "交检台", ["SIGN", "PACK"]),
    machine("F1", "装配台", ["FIT"]),
  ];
  function job(id, name, tool, roles, release, due, duration, value, after = []) {
    return { id, name, tool, roles, release, due, duration, value, after };
  }
  const orders = [
    job("JA", "样件车削", "CNC", ["CNC", "GAUGE"], 0, 5, 4, 9),
    job("JB", "原线保供", "TURN", ["TURN"], 0, 4, 4, 8),
    job("JC", "首件签验", "SIGN", ["SIGN"], 4, 8, 2, 6, ["JA"]),
    job("JD", "配套装配", "FIT", ["FIT", "GAUGE"], 6, 11, 4, 12, ["JC"]),
    job("JE", "成套复核", "PACK", ["PACK", "SIGN"], 10, 16, 3, 12, ["JD"]),
    job("JF", "返修件", "CNC", ["CNC"], 6, 12, 4, 5),
    job("JG", "原线抽检", "SIGN", ["SIGN"], 4, 10, 2, 3, ["JB"]),
  ];
  return { id: "WEST-1", horizon: 16, people, machines, skills, orders };
}
