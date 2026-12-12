import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { brotliCompressSync } from "node:zlib";
import { createHash } from "node:crypto";
import { shop } from "./scenarios/example.js";
import { Floor } from "./planning/floor.js";
import { Book } from "./scenarios/book.js";
const data = shop();
let book = new Book(new Floor(data));
const resources = {};
function put(key, body, kind) {
  let raw = Buffer.from(body);
  let compressed = brotliCompressSync(raw);
  let token = createHash("sha256").update(raw).digest("hex");
  let folder = "dist" + key.slice(0, key.lastIndexOf("/"));
  mkdirSync(folder, { recursive: true });
  writeFileSync("dist" + key, compressed);
  resources[key] = { type: kind, bytes: compressed.length, token };
}
for (let file of [
  "index.html",
  "lab.css",
  "main.js",
  "detail.js",
  "schedule.js",
  "compare.js",
  "eligibility.js",
  "service.js",
  "../scenarios/book.js",
  "../planning/floor.js",
  "../planning/search.js",
  "../skills/registry.js",
]) {
  let key = file.startsWith("../") ? file.slice(3) : "lab/" + file;
  let kind = file.endsWith(".html")
    ? "text/html"
    : file.endsWith(".css")
      ? "text/css"
      : "text/javascript";
  put("/" + key, readFileSync(key), kind);
}
put("/floor", JSON.stringify(data), "application/json");
put(
  "/catalog",
  JSON.stringify({
    id: data.id,
    summary: book.list()[0],
    skills: data.skills.map(({ id, name }) => ({ id, name })),
    orders: data.orders,
  }),
  "application/json",
);
writeFileSync("dist/map.json", JSON.stringify(resources));
console.log(
  "资源字节",
  Object.fromEntries(
    Object.entries(resources).map(([name, r]) => [name, r.bytes]),
  ),
);
