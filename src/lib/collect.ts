import { parse } from "node-html-parser";
import { CheckError, parseTarget, safeFetch, type Page } from "./safe-fetch";
import type { Snapshot } from "./types";

const MAX_SCRIPTS = 25;

// Only asks for things a normal visitor's browser could ask for.
// It doesn't log in, submit forms or guess at hidden files.
export async function collect(input: string, allowLocal = false): Promise<Snapshot> {
  const options = { allowLocal, signal: AbortSignal.timeout(25_000) };
  const target = parseTarget(input, allowLocal);

  let page: Page;
  try {
    page = await safeFetch(target, options);
  } catch (error) {
    throw explain(error);
  }
  if (page.status >= 400)
    throw new CheckError(
      page.status === 401 || page.status === 403
        ? `The site refused the check (error ${page.status}). It may be password protected or blocking automated visits.`
        : `The page answered with error ${page.status}, so there is nothing to check yet.`,
    );
  if (!/html/i.test(page.headers["content-type"] ?? "text/html"))
    throw new CheckError("That address isn’t a web page. Enter your app’s home page.");

  const base = new URL(page.url);
  const tryFetch = (url: string | URL, extra = {}) =>
    safeFetch(url, { ...options, ...extra }).catch(() => null);

  const urls = scriptUrls(page.body, base);
  const plainHttp = new URL("/", base);
  plainHttp.protocol = "http:";

  const [scripts, insecure, robots, icon, unknown] = await Promise.all([
    Promise.all(urls.slice(0, MAX_SCRIPTS).map((url) => tryFetch(url))),
    base.protocol === "https:" ? tryFetch(plainHttp, { maxRedirects: 0, maxBytes: 1000 }) : null,
    tryFetch(new URL("/robots.txt", base), { maxBytes: 100_000 }),
    hasIconTag(page.body) ? null : tryFetch(new URL("/favicon.ico", base), { maxBytes: 1000 }),
    tryFetch(new URL("/launch-check-page-that-does-not-exist", base), { maxBytes: 1000 }),
  ]);

  const loaded = scripts.filter((s): s is Page => s?.status === 200);

  return {
    url: page.url,
    status: page.status,
    headers: page.headers,
    html: page.body,
    responseMs: page.ms,
    scripts: loaded.map((s) => ({ url: s.url, body: s.body })),
    skippedScripts: urls.length - loaded.length,
    httpRedirects: insecure ? redirectsToHttps(insecure, plainHttp) : null,
    publicSourceMap: await findSourceMap(loaded, tryFetch),
    robotsTxt: robots?.status === 200 && !/<html/i.test(robots.body) ? robots.body : null,
    hasFavicon: hasIconTag(page.body) || (icon?.status === 200 && /image|octet/i.test(icon.headers["content-type"] ?? "")),
    unknownPageStatus: unknown?.status ?? null,
  };
}

export function scriptUrls(html: string, base: URL): string[] {
  const root = parse(html);
  const links = [
    ...root.querySelectorAll("script[src]").map((el) => el.getAttribute("src")),
    ...root.querySelectorAll('link[rel="modulepreload"]').map((el) => el.getAttribute("href")),
  ];
  const urls = new Set<string>();
  for (const link of links) {
    if (!link || !URL.canParse(link, base.href)) continue;
    const url = new URL(link, base);
    // other people's scripts, like analytics, aren't the app's own code
    if (url.origin === base.origin) urls.add(url.href);
  }
  return [...urls];
}

function hasIconTag(html: string): boolean {
  return parse(html).querySelectorAll("link[rel]").some((el) => /\bicon\b/i.test(el.getAttribute("rel") ?? ""));
}

function redirectsToHttps(page: Page, from: URL): boolean {
  const to = page.headers.location;
  return page.status >= 300 && page.status < 400 && !!to && new URL(to, from).protocol === "https:";
}

async function findSourceMap(
  scripts: Page[],
  tryFetch: (url: URL, extra?: object) => Promise<Page | null>,
): Promise<string | null> {
  for (const script of scripts) {
    const name = script.body.slice(-500).match(/\/\/# sourceMappingURL=(\S+)/)?.[1];
    if (!name || name.startsWith("data:") || !URL.canParse(name, script.url)) continue;
    const url = new URL(name, script.url);
    if (url.origin !== new URL(script.url).origin) continue;
    const map = await tryFetch(url, { maxBytes: 2000 });
    // one is enough to know they are public
    return map?.status === 200 && map.body.trimStart().startsWith("{") ? url.href : null;
  }
  return null;
}

function explain(error: unknown): CheckError {
  if (error instanceof CheckError) return error;
  const { code = "", name = "" } = error as { code?: string; name?: string };
  if (code === "ENOTFOUND" || code === "EAI_AGAIN")
    return new CheckError("No site was found at that address. Check the spelling.");
  if (name === "AbortError" || name === "TimeoutError" || code === "ABORT_ERR")
    return new CheckError("The site took too long to answer.");
  if (/CERT|SELF_SIGNED|TLS|SSL|UNABLE_TO/.test(code))
    return new CheckError("The site’s security certificate isn’t valid, so browsers will warn your visitors. Fix that first.");
  return new CheckError("The site couldn’t be reached. Is it live?");
}
