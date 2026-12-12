import { preview } from "./preview.js";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { once } from "node:events";
import assert from "node:assert/strict";
import { Floor } from "./planning/floor.js";
import { audit } from "./planning/search.js";
import { shop } from "./scenarios/example.js";
const { chromium } = createRequire(import.meta.url)(
  process.env.CELL_PLAYWRIGHT ||
    "/opt/ccusr/browser-runtime/node_modules/playwright",
);
const server = preview();
server.listen(0, "127.0.0.1");
await once(server, "listening");
const address = "http://127.0.0.1:" + server.address().port;
async function trial(browser, width) {
  const context = await browser.newContext({ viewport: { width, height: 820 } });
  try {
    let page = await context.newPage();
    page.setDefaultTimeout(5000);
    const events = [],
      errors = [],
      cuts = [];
    const cdp = await context.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 3 });
    context.on("response", (res) => {
      let path = new URL(res.url()).pathname;
      let headers = res.headers();
      events.push({
        path,
        bytes: Number(headers["content-length"]),
        encoding: headers["content-encoding"],
        at: Date.now(),
        code: res.status(),
      });
    });
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript(() => {
      window.profile = { long: [], layout: [], measures: [] };
      for (let type of ["longtask", "layout-shift"]) {
        new PerformanceObserver((batch) => {
          for (let item of batch.getEntries()) {
            if (type === "longtask")
              window.profile.long.push({
                at: item.startTime,
                duration: item.duration,
              });
            else
              window.profile.layout.push({
                at: item.startTime,
                value: item.value,
                input: item.hadRecentInput,
              });
          }
        }).observe({ type, buffered: true });
      }
    });
    const click = (text) =>
      page.getByRole("button", { name: text, exact: true }).click();
    const heading = (text) =>
      page.getByRole("heading", { name: text, exact: true }).waitFor();
    const job = (key) => page.locator("[data-job=" + key + "]");
    let seen = 0;
    let start = Date.now();
    async function mark(label, budget) {
      await page.evaluate(
        () =>
          new Promise((r) =>
            requestAnimationFrame(() => requestAnimationFrame(() => r())),
          ),
      );
      let files = events.slice(seen);
      seen = events.length;
      let bytes = 0;
      for (let file of files) {
        assert.equal(file.code, 200);
        assert.equal(file.encoding, "br");
        if (file.path.endsWith(".js")) bytes += file.bytes;
      }
      const duration = Date.now() - start;
      cuts.push({
        label,
        bytes,
        duration,
        files: files.map((f) => [f.path, f.bytes, f.at - start]),
      });
      assert.ok(bytes <= budget * 1024, label + " 脚本 " + bytes);
      start = Date.now();
    }
    await page.goto(address);
    await heading("工艺能力 189 项");
    assert.equal(await page.locator(".tiles button").count(), 189);
    assert.equal(
      events.some((e) => e.path === "/floor"),
      false,
    );
    await mark("目录", 4);
    await page.getByRole("searchbox").fill("GAUGE");
    await click("GAUGE · 量测互认");
    await heading("GAUGE 量测互认");
    await click("原线量测");
    await heading("OLD 原线量测");
    assert.equal(
      events.some((e) => e.path.endsWith("schedule.js")),
      false,
    );
    assert.ok(events.some((e) => e.path.endsWith("search.js")));
    await mark("资格关系", 11);
    await click("试排工序");
    await heading("原班组 · 最优 · 55");
    assert.equal(await page.locator("[data-job]").count(), 7);
    assert.match(await job("JA").innerText(), /M2/);
    await mark("基准排班", 4);
    await page.getByPlaceholder("例如 周二试产").fill("停证");
    await click("另存试排");
    await heading("停证 · 最优 · 55");
    await click("锁定 JA");
    await page.getByText("解除 锁定 JA", { exact: true }).waitFor();
    await page.getByLabel("能力项").selectOption("OLD");
    await click("暂停资格");
    await heading("停证 · 锁定不可行 · —");
    assert.equal(await page.getByText("下载排班单").count(), 0);
    await click("解除 锁定 JA");
    await heading("停证 · 最优 · 40");
    assert.match(await job("JA").innerText(), /CNC \/ WU/);
    const download = page.waitForEvent("download");
    await click("下载排班单");
    const saved = await download;
    const file = await saved.path();
    const report = JSON.parse(await readFile(file, "utf8"));
    assert.equal(audit(new Floor(shop()), report.settings, report.slots), 40);
    assert.ok(report.unplanned.includes("JE"));
    await mark("停证重排", 0);
    await click("核对资格");
    await page.getByText("LI 的资格依据", { exact: true }).first().waitFor();
    assert.match(await page.locator("#panel").innerText(), /暂停使用/);
    await mark("资格追问", 2);
    await click("比较方案");
    await heading("价值差 -15");
    assert.equal(await page.locator(".bar").count(), 9);
    await mark("差异", 2);
    await click("试排工序");
    await click("撤销调整");
    await heading("停证 · 锁定不可行 · —");
    await click("撤销调整");
    await heading("停证 · 最优 · 55");
    await page.locator("#panel input[type=file]").setInputFiles(file);
    await heading("停证 · 最优 · 40");
    await page.getByLabel("当前方案").selectOption("BASE");
    await heading("原班组 · 最优 · 55");
    await page.evaluate(() => {
      for (let id of ["verify", "plan", "catalog", "compare", "catalog", "plan"])
        document.getElementById(id).click();
    });
    await heading("原班组 · 最优 · 55");
    await mark("重开与切换", 0);
    const metrics = await page.evaluate(() => ({
      ...window.profile,
      width: document.body.scrollWidth,
      view: document.querySelector("[data-view]").dataset.view,
      title: document.querySelector("h2").textContent,
      urls: performance
        .getEntriesByType("resource")
        .map((r) => [r.name, r.startTime, r.responseEnd]),
    }));
    assert.equal(metrics.view, "plan");
    assert.equal(metrics.title, "原班组 · 最优 · 55");
    assert.ok(metrics.width <= width);
    assert.deepEqual(errors, []);
    console.log(
      JSON.stringify({
        width,
        cuts,
        metrics,
        score: report.score,
        unplanned: report.unplanned,
      }),
    );
  } finally {
    await context.close();
  }
}
try {
  const browser = await chromium.launch({ args: ["--no-sandbox"] });
  try {
    console.log("浏览器", browser.version());
    for (let width of [390, 1280, 390]) await trial(browser, width);
  } finally {
    await browser.close();
  }
} finally {
  server.close();
}
