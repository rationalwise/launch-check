import http from "node:http";
import type { AddressInfo } from "node:net";
import zlib from "node:zlib";
import { afterAll, beforeAll, expect, it } from "vitest";
import { buildReport } from "@/lib/checks";
import { collect } from "@/lib/collect";
import { safeFetch } from "@/lib/safe-fetch";
import { supabaseToken } from "./helpers";

// a small real server, so the whole path from address to report is tested
const token = supabaseToken("service_role");
const pages: Record<string, [number, string, string | Buffer, object?]> = {
  "/": [200, "text/html", `<html><title>Vite + React + TS</title><script src="/app.js"></script><script src="/gone.js"></script><script src="https://cdn.example/other.js"></script></html>`],
  "/app.js": [200, "text/javascript", `const key="${token}";\n//# sourceMappingURL=app.js.map`],
  "/app.js.map": [200, "application/json", `{"version":3}`],
  "/robots.txt": [200, "text/plain", "User-agent: *\nDisallow: /"],
  "/moved": [302, "text/plain", "", { location: "/" }],
  "/loop": [302, "text/plain", "", { location: "/loop" }],
  "/private": [401, "text/html", ""],
  "/photo": [200, "image/png", "x"],
  "/bomb": [200, "text/html", zlib.gzipSync(Buffer.alloc(20_000_000, "a")), { "content-encoding": "gzip" }],
};

let base = "";
const asked: string[] = [];
const server = http.createServer((req, res) => {
  asked.push(req.url!);
  const [status, type, body, headers] = pages[req.url!] ?? [404, "text/plain", "not here"];
  res.writeHead(status, { "content-type": type, ...headers }).end(body);
});
beforeAll(async () => {
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => { server.close(); });

it("reads a site and reports what is wrong with it", async () => {
  const snapshot = await collect(`${base}/moved`, true);
  expect(snapshot.url).toBe(`${base}/`);
  expect(snapshot.scripts).toHaveLength(1);
  expect(snapshot.skippedScripts).toBe(1);

  const report = buildReport(snapshot);
  const status = Object.fromEntries(report.results.map((r) => [r.id, r.status]));
  expect(report.verdict).toBe("stop");
  expect(status).toMatchObject({ secrets: "fail", noindex: "fail", title: "fail", "source-maps": "warn", "not-found": "pass" });
});

it("only asks for what a browser would", async () => {
  asked.length = 0;
  await collect(base, true);
  expect(asked.sort()).toEqual(["/", "/app.js", "/app.js.map", "/favicon.ico", "/gone.js", "/launch-check-page-that-does-not-exist", "/robots.txt"]);
});

it("explains itself when it can't check", async () => {
  await expect(collect(`${base}/private`, true)).rejects.toThrow(/password protected/);
  await expect(collect(`${base}/nothing`, true)).rejects.toThrow(/error 404/);
  await expect(collect(`${base}/photo`, true)).rejects.toThrow(/isn’t a web page/);
  await expect(collect(`${base}/loop`, true)).rejects.toThrow(/too many times/);
  await expect(collect("http://127.0.0.1:1", true)).rejects.toThrow(/couldn’t be reached/);
});

it("stops reading a page that is too big", async () => {
  const page = await safeFetch(`${base}/bomb`, { allowLocal: true, maxBytes: 100_000 });
  expect(page.body).toHaveLength(100_000);
});
