import { describe, expect, it } from "vitest";
import { buildReport } from "@/lib/checks";
import { sample } from "@/lib/sample";
import type { Snapshot } from "@/lib/types";
import { fakeKey, healthy, supabaseToken } from "./helpers";

const run = (changes: Partial<Snapshot>) => buildReport({ ...healthy, ...changes });
const result = (id: string, changes: Partial<Snapshot>) => run(changes).results.find((r) => r.id === id)!;
const script = (body: string) => ({ scripts: [{ url: "https://good.example/app.js", body }] });

describe("verdict", () => {
  it("is go when nothing is wrong", () => {
    const report = run({});
    expect(report.results.filter((r) => r.status === "fail" || r.status === "warn")).toEqual([]);
    expect(report.verdict).toBe("go");
  });

  it("is caution with only small problems, stop with a serious one", () => {
    expect(run({ hasFavicon: false }).verdict).toBe("caution");
    expect(run({ hasFavicon: false, url: "http://good.example/" }).verdict).toBe("stop");
  });

  it("puts serious problems first and gives each problem a fix", () => {
    const { results } = buildReport(sample);
    const ranks = results.map((r) => ["fail", "warn", "pass", "skip"].indexOf(r.status));
    expect(ranks).toEqual([...ranks].sort());
    for (const r of results) expect(!!r.fix).toBe(r.status === "fail" || r.status === "warn");
  });
});

describe("private keys", () => {
  it("catches a Supabase service_role key and never shows it whole", () => {
    const token = supabaseToken("service_role");
    const found = result("secrets", script(`createClient(u,"${token}")`));
    expect(found.status).toBe("fail");
    expect(found.found).toContain("service_role");
    expect(JSON.stringify(run(script(token)))).not.toContain(token);
  });

  it("leaves public keys alone", () => {
    const safe = [supabaseToken("anon"), fakeKey("pk_" + "live_"), fakeKey("sb_" + "publishable_")].join(" ");
    expect(result("secrets", script(safe)).status).toBe("pass");
  });

  it.each(["sk_" + "live_", "sk-" + "ant-", "sk-" + "proj-", "sb_" + "secret_", "ghp_"])("catches %s keys", (prefix) => {
    expect(result("secrets", script(`k="${fakeKey(prefix)}"`)).status).toBe("fail");
  });

  it("catches a database address with a password, but not a template for one", () => {
    expect(result("secrets", script('"postgres://' + 'admin:hunter22@db.example.com/app"')).status).toBe("fail");
    expect(result("secrets", script("`postgres://${user}:${password}@${host}/app`")).status).toBe("pass");
  });
});

describe("leftovers from building", () => {
  it("spots Stripe test mode", () => {
    const test = fakeKey("pk_" + "test_");
    const live = fakeKey("pk_" + "live_");
    expect(result("test-payments", script(test)).status).toBe("fail");
    expect(result("test-payments", script(test + " " + live)).status).toBe("warn");
    expect(result("test-payments", script(live)).status).toBe("pass");
    expect(result("test-payments", {}).status).toBe("skip");
  });

  it("spots localhost, but not the defaults inside popular libraries", () => {
    expect(result("localhost", script('fetch("http://localhost:3001/api")')).found).toContain("http://localhost:3001");
    expect(result("localhost", script('"http://localhost:9999" "http://localhost:9099"')).status).toBe("pass");
  });

  it.each(["Vite + React + TS", "Create Next App", "React App", ""])("spots the starter title %j", (title) => {
    expect(result("title", { html: healthy.html.replace(/<title>.*<\/title>/, `<title>${title}</title>`) }).status).toBe("fail");
  });

  it("accepts a real title that starts like a starter one", () => {
    expect(result("title", { html: healthy.html.replace(/<title>.*<\/title>/, "<title>Homestead: farm records</title>") }).status).toBe("pass");
  });
});

describe("search engines", () => {
  it("spots noindex in the page and in the headers", () => {
    expect(result("noindex", { html: healthy.html.replace("</head>", '<meta name="robots" content="noindex"></head>') }).status).toBe("fail");
    expect(result("noindex", { headers: { ...healthy.headers, "x-robots-tag": "noindex" } }).status).toBe("fail");
  });

  it.each([
    ["User-agent: *\nDisallow: /", "fail"],
    ["User-agent: GPTBot\nUser-agent: *\nDisallow: /", "fail"],
    ["User-agent: GPTBot\nDisallow: /\n\nUser-agent: *\nAllow: /", "pass"],
    ["User-agent: *\nDisallow: /admin", "pass"],
    ["User-agent: *\nDisallow:", "pass"],
  ])("reads robots.txt %j", (robotsTxt, status) => {
    expect(result("noindex", { robotsTxt }).status).toBe(status);
  });
});

describe("the rest", () => {
  it("accepts frame-ancestors in place of X-Frame-Options", () => {
    const { "x-frame-options": _, ...headers } = healthy.headers;
    expect(result("headers", { headers }).found).toContain("X-Frame-Options");
    expect(result("headers", { headers: { ...headers, "content-security-policy": "frame-ancestors 'none'" } }).status).toBe("pass");
  });

  it("judges what a wrong address answers", () => {
    expect(result("not-found", { unknownPageStatus: 200 }).status).toBe("warn");
    expect(result("not-found", { unknownPageStatus: 500 }).status).toBe("fail");
    expect(result("not-found", { unknownPageStatus: null }).status).toBe("skip");
  });

  it("wants a full address for the share picture", () => {
    expect(result("share", { html: healthy.html.replace("https://good.example/share.png", "/share.png") }).status).toBe("warn");
  });
});
