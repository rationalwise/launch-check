import { parse, type HTMLElement } from "node-html-parser";
import { findSecrets } from "./secrets";
import type { Report, Result, Snapshot, Verdict } from "./types";

type Page = Snapshot & { doc: HTMLElement; code: string };
type Outcome = Omit<Result, "id" | "title">;
type Check = { id: string; title: string; run: (page: Page) => Outcome };

const pass = (found: string): Outcome => ({ status: "pass", found });
const skip = (found: string): Outcome => ({ status: "skip", found });
const warn = (found: string, fix: string): Outcome => ({ status: "warn", found, fix });
const fail = (found: string, fix: string): Outcome => ({ status: "fail", found, fix });

// unused defaults that ship inside supabase-js, firebase and opentelemetry
const libraryPorts = new Set(["9999", "9099", "4318"]);

// Most serious first. The report keeps this order within each group.
export const checks: Check[] = [
  {
    id: "secrets",
    title: "Private keys in the page code",
    run: ({ code, skippedScripts }) => {
      const leaks = findSecrets(code);
      if (!leaks.length)
        return pass(skippedScripts ? "None found in the code we could read." : "None found.");
      return fail(
        `Anyone can read this in your page’s code: ${list(leaks.map((l) => `${l.kind} (${l.preview})`))}.`,
        "Replace the key with a new one today, since the old one may already be copied. Then move it to the server, where visitors can’t see it.",
      );
    },
  },
  {
    id: "https",
    title: "Secure connection",
    run: ({ url, httpRedirects }) => {
      if (new URL(url).protocol !== "https:")
        return fail("The site opens without https, so browsers mark it as not secure.", "Turn on https at your host. Most hosts include it for free.");
      if (httpRedirects === null) return pass("The site uses https. We couldn’t test the http address.");
      if (!httpRedirects)
        return warn("The http address doesn’t send visitors to https.", "Turn on the redirect to https at your host.");
      return pass("The site uses https, and http visitors are sent there.");
    },
  },
  {
    id: "noindex",
    title: "Visible to search engines",
    run: ({ doc, headers, robotsTxt }) => {
      const tag = `${meta(doc, "robots") ?? ""} ${headers["x-robots-tag"] ?? ""}`;
      if (/noindex|\bnone\b/i.test(tag))
        return fail("The page tells search engines not to list it.", "Remove the noindex setting. It is often left over from testing.");
      if (robotsTxt && blocksEveryone(robotsTxt))
        return fail("robots.txt blocks every search engine from the whole site.", 'Change "Disallow: /" in robots.txt to "Allow: /".');
      return pass("Nothing blocks search engines.");
    },
  },
  {
    id: "test-payments",
    title: "Payment mode",
    run: ({ code }) => {
      const test = /\bpk_test_[A-Za-z0-9]{16,}/.test(code);
      const live = /\bpk_live_[A-Za-z0-9]{16,}/.test(code);
      if (test && !live)
        return fail("Stripe is in test mode, so real cards will be declined.", "Switch to your live Stripe keys, then make one real payment and refund it.");
      if (test) return warn("The code holds both a test and a live Stripe key.", "Remove the test key, then make one real payment to be sure.");
      if (live) return pass("Stripe is using a live key.");
      return skip("No Stripe key found on this page.");
    },
  },
  {
    id: "localhost",
    title: "Links to your own computer",
    run: ({ code }) => {
      const hits = new Set(
        [...code.matchAll(/https?:\/\/(?:localhost|127\.0\.0\.1):(\d{2,5})/g)]
          .filter(([, port]) => !libraryPorts.has(port))
          .map(([address]) => address),
      );
      if (!hits.size) return pass("None found.");
      return warn(
        `The code mentions ${list([...hits].slice(0, 3))}, which only works on the computer it was built on.`,
        "Check that the live site uses its real address. This is usually a missing environment variable at the host.",
      );
    },
  },
  {
    id: "headers",
    title: "Browser protections",
    run: ({ url, headers }) => {
      const csp = headers["content-security-policy"] ?? "";
      const missing = [
        new URL(url).protocol === "https:" && !headers["strict-transport-security"] && "Strict-Transport-Security",
        !headers["x-frame-options"] && !/frame-ancestors/i.test(csp) && "X-Frame-Options",
        !/nosniff/i.test(headers["x-content-type-options"] ?? "") && "X-Content-Type-Options",
      ].filter((name): name is string => !!name);
      if (!missing.length) return pass("The basic protection headers are on.");
      return warn(
        `Missing: ${list(missing)}. Without them it is easier to trick your visitors.`,
        "Add the missing headers in your host or framework settings. It takes a few lines.",
      );
    },
  },
  {
    id: "source-maps",
    title: "Original source code",
    run: ({ publicSourceMap }) =>
      publicSourceMap
        ? warn(`Your readable source code can be downloaded from ${new URL(publicSourceMap).pathname}.`, "Turn off public source maps in your build settings.")
        : pass("Not published."),
  },
  {
    id: "title",
    title: "Page title",
    run: ({ doc }) => {
      const title = doc.querySelector("title")?.text.trim() ?? "";
      const fix = "Write a title with your app’s name and what it does, in about 60 characters.";
      if (!title) return fail("The page has no title.", fix);
      if (/^(vite|react app|create next app|next\.?js|lovable app|bolt|untitled|home|index|document|my app|my-app)\b/i.test(title))
        return fail(`The title is still “${title}”, which comes from the starter template.`, fix);
      return pass(`“${title}”`);
    },
  },
  {
    id: "description",
    title: "Search description",
    run: ({ doc }) => {
      const text = meta(doc, "description")?.trim();
      const fix = "Write one or two sentences on who the app is for and what it does.";
      if (!text) return warn("There is no description, so Google picks its own text.", fix);
      if (/generated by create next app|lovable generated project|web site created using create-react-app/i.test(text))
        return warn(`The description is still “${text}”.`, fix);
      return pass("Written.");
    },
  },
  {
    id: "share",
    title: "Preview when shared",
    run: ({ doc }) => {
      const missing = [
        !meta(doc, "og:title") && "a title",
        !meta(doc, "og:image") && "a picture",
      ].filter((name): name is string => !!name);
      if (missing.length)
        return warn(`A link shared on WhatsApp or LinkedIn is missing ${list(missing)}.`, "Add the og:title and og:image tags. The picture should be 1200 by 630 pixels.");
      if (!/^https?:\/\//i.test(meta(doc, "og:image")!))
        return warn("The preview picture has no full address, so most apps won’t show it.", "Start the og:image address with https://.");
      return pass("Links show a title and a picture.");
    },
  },
  {
    id: "mobile",
    title: "Fits a phone",
    run: ({ doc }) =>
      /width\s*=\s*device-width/i.test(meta(doc, "viewport") ?? "")
        ? pass("The page is set up for small screens.")
        : fail("Phones will show a tiny desktop page.", 'Add <meta name="viewport" content="width=device-width, initial-scale=1">.'),
  },
  {
    id: "not-found",
    title: "Wrong addresses",
    run: ({ unknownPageStatus }) => {
      if (unknownPageStatus === null) return skip("We couldn’t test a wrong address.");
      if (unknownPageStatus === 404 || unknownPageStatus === 410) return pass("A page that doesn’t exist answers with “not found”.");
      if (unknownPageStatus >= 500)
        return fail(`A page that doesn’t exist crashes with error ${unknownPageStatus}.`, "Add a “page not found” page.");
      return warn(
        "A page that doesn’t exist still answers as if it does, so search engines may list broken links.",
        "Add a “page not found” page and have the server send status 404 with it.",
      );
    },
  },
  {
    id: "speed",
    title: "First answer from the server",
    run: ({ responseMs }) => {
      const seconds = (responseMs / 1000).toFixed(2);
      return responseMs > 2000
        ? warn(`It took ${seconds} seconds before anything arrived.`, "Try again to rule out a slow start. If it stays slow, look at the database calls on the home page.")
        : pass(`${seconds} seconds.`);
    },
  },
  {
    id: "icon",
    title: "Browser tab icon",
    run: ({ hasFavicon }) =>
      hasFavicon ? pass("Found.") : warn("The browser tab shows a blank icon.", "Add a favicon with your logo."),
  },
  {
    id: "language",
    title: "Page language",
    run: ({ doc }) => {
      const lang = doc.querySelector("html")?.getAttribute("lang");
      return lang ? pass(`Set to “${lang}”.`) : warn("Screen readers can’t tell which language to read.", 'Add it to the page, like <html lang="en">.');
    },
  },
];

const order = { fail: 0, warn: 1, pass: 2, skip: 3 };

export function buildReport(snapshot: Snapshot, checkedAt = new Date()): Report {
  const page: Page = {
    ...snapshot,
    doc: parse(snapshot.html),
    code: [snapshot.html, ...snapshot.scripts.map((s) => s.body)].join("\n"),
  };
  const results = checks
    .map(({ id, title, run }) => ({ id, title, ...run(page) }))
    .sort((a, b) => order[a.status] - order[b.status]);
  return { url: snapshot.url, checkedAt: checkedAt.toISOString(), verdict: verdictOf(results), results, skippedScripts: snapshot.skippedScripts };
}

export function verdictOf(results: Pick<Result, "status">[]): Verdict {
  if (results.some((r) => r.status === "fail")) return "stop";
  return results.some((r) => r.status === "warn") ? "caution" : "go";
}

function meta(doc: HTMLElement, name: string): string | undefined {
  return doc
    .querySelectorAll("meta")
    .find((el) => (el.getAttribute("name") ?? el.getAttribute("property"))?.toLowerCase() === name)
    ?.getAttribute("content");
}

// true only when the rules for all robots close the whole site
function blocksEveryone(robots: string): boolean {
  let forEveryone = false;
  let readingAgents = false;
  let closed = false;
  for (const raw of robots.split(/\r?\n/)) {
    const [, key, value] = raw.replace(/#.*/, "").match(/^\s*([\w-]+)\s*:\s*(.*?)\s*$/) ?? [];
    if (!key) continue;
    if (/^user-agent$/i.test(key)) {
      // several user-agent lines in a row share the rules below them
      forEveryone = (readingAgents && forEveryone) || value === "*";
      readingAgents = true;
      continue;
    }
    readingAgents = false;
    if (!forEveryone) continue;
    if (/^disallow$/i.test(key) && value === "/") closed = true;
    if (/^allow$/i.test(key) && value) return false;
  }
  return closed;
}

function list(items: string[]): string {
  return items.length < 2 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}
