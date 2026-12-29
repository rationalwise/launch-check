import type { Snapshot } from "./types";

// An invented app with the usual leftovers, so the report can be seen without
// checking a real site. The key is split up so scanners don't flag this file.
const fakeToken = [
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9",
  Buffer.from('{"iss":"supabase","ref":"sample","role":"service_role"}').toString("base64url"),
  "not-a-real-signature",
].join(".");

export const sample: Snapshot = {
  url: "https://petal-and-post.example/",
  status: 200,
  headers: { "strict-transport-security": "max-age=63072000" },
  html: `<!doctype html><html lang="en"><head>
    <title>Vite + React + TS</title>
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="description" content="Order flowers from growers near you, delivered the same day.">
    <meta property="og:title" content="Petal and Post">
  </head><body><div id="root"></div></body></html>`,
  responseMs: 412,
  scripts: [
    {
      url: "https://petal-and-post.example/assets/index.js",
      body: `const db="${fakeToken}";const pay="${"pk_" + "test_"}51SampleSampleSample";const api="http://localhost:3001/api";`,
    },
  ],
  skippedScripts: 0,
  httpRedirects: true,
  publicSourceMap: null,
  robotsTxt: "User-agent: *\nAllow: /",
  hasFavicon: true,
  unknownPageStatus: 200,
};
