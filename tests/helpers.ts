import type { Snapshot } from "@/lib/types";

// a site with nothing wrong, so each test only changes the part it is about
export const healthy: Snapshot = {
  url: "https://good.example/",
  status: 200,
  headers: {
    "strict-transport-security": "max-age=63072000",
    "x-frame-options": "DENY",
    "x-content-type-options": "nosniff",
  },
  html: `<!doctype html><html lang="en"><head>
    <title>Tidy Books: invoices for small shops</title>
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="description" content="Send an invoice in a minute.">
    <meta property="og:title" content="Tidy Books">
    <meta property="og:image" content="https://good.example/share.png">
  </head><body></body></html>`,
  responseMs: 120,
  scripts: [],
  skippedScripts: 0,
  httpRedirects: true,
  publicSourceMap: null,
  robotsTxt: null,
  hasFavicon: true,
  unknownPageStatus: 404,
};

// built at run time so no key-shaped text sits in the repository
export const supabaseToken = (role: string) =>
  ["eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9", Buffer.from(JSON.stringify({ iss: "supabase", role })).toString("base64url"), "x".repeat(43)].join(".");
export const fakeKey = (prefix: string) => prefix + "a1B2".repeat(10);
