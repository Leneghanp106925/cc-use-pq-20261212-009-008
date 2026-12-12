import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
export function preview() {
  let manifest = JSON.parse(readFileSync("dist/map.json"));
  return createServer((req, res) => {
    let path = req.url === "/" ? "/lab/index.html" : req.url;
    let record = manifest[path];
    if (!Object.hasOwn(manifest, path) || req.method !== "GET") {
      res.writeHead(404);
      return res.end("无此资源");
    }
    const etag = '"' + record.token + '"';
    if (req.headers["if-none-match"] === etag) {
      res.writeHead(304, { ETag: etag });
      return res.end();
    }
    res.writeHead(200, {
      "Content-Type": record.type + "; charset=utf-8",
      "Content-Encoding": "br",
      "Content-Length": record.bytes,
      "Cache-Control": "no-cache",
      ETag: etag,
    });
    res.end(readFileSync("dist" + path));
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT || 8104);
  preview().listen(port, "127.0.0.1", () =>
    console.log("转产试排 http://127.0.0.1:" + port),
  );
}
