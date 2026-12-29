import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import zlib from "node:zlib";

// This server opens addresses that strangers type in, so it must never
// reach anything inside the private network it runs on.

export class CheckError extends Error {}

const blocked = new net.BlockList();
for (const [ip, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8],
  ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24],
  ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) blocked.addSubnet(ip, bits, "ipv4");

// only normal public IPv6 is allowed, minus the ranges that can wrap an IPv4 address
const publicV6 = new net.BlockList();
publicV6.addSubnet("2000::", 3, "ipv6");
const blockedV6 = new net.BlockList();
blockedV6.addSubnet("2001::", 23, "ipv6");
blockedV6.addSubnet("2001:db8::", 32, "ipv6");
blockedV6.addSubnet("2002::", 16, "ipv6");

export function isPrivateAddress(ip: string): boolean {
  if (net.isIPv4(ip)) return blocked.check(ip, "ipv4");
  if (net.isIPv6(ip)) return !publicV6.check(ip, "ipv6") || blockedV6.check(ip, "ipv6");
  return true;
}

export function parseTarget(input: string, allowLocal = false): URL {
  const text = input.trim();
  if (!text) throw new CheckError("Enter the address of your app, like myapp.com.");
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    throw new CheckError("That doesn’t look like a web address. Try something like myapp.com.");
  }
  assertAllowed(url, allowLocal);
  url.hash = "";
  return url;
}

function assertAllowed(url: URL, allowLocal: boolean) {
  if (url.protocol !== "http:" && url.protocol !== "https:")
    throw new CheckError("Only http and https addresses can be checked.");
  if (url.username || url.password)
    throw new CheckError("Remove the username and password from the address.");
  if (allowLocal) return;
  if (url.port) throw new CheckError("Only the standard web ports can be checked.");
  // Node skips the DNS lookup for plain IPs, so they need their own check here
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(host) ? isPrivateAddress(host) : !host.includes("."))
    throw new CheckError("That address is on a private network, so it can’t be checked from here.");
}

// Checking the IP at connect time means a domain can't pass the check
// and then point somewhere else a moment later.
export const guardedLookup: net.LookupFunction = (hostname, options, callback) => {
  dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, "", 0);
    if (!addresses.length || addresses.some((a) => isPrivateAddress(a.address)))
      return callback(new CheckError("That address is on a private network, so it can’t be checked from here."), "", 0);
    if (options.all) return callback(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
};

export type Page = {
  url: string;
  status: number;
  headers: Record<string, string>;
  body: string;
  ms: number;
};

type Options = { allowLocal?: boolean; signal?: AbortSignal; maxBytes?: number; maxRedirects?: number };

export async function safeFetch(target: string | URL, options: Options = {}): Promise<Page> {
  const { allowLocal = false, maxRedirects = 5 } = options;
  let url = new URL(target);
  for (let hop = 0; ; hop++) {
    assertAllowed(url, allowLocal);
    const page = await request(url, options);
    const next = page.headers.location;
    if (page.status < 300 || page.status >= 400 || !next || maxRedirects === 0) return page;
    if (hop >= maxRedirects) throw new CheckError("The address redirects too many times.");
    url = new URL(next, url);
  }
}

function request(url: URL, { allowLocal, signal, maxBytes = 3_000_000 }: Options): Promise<Page> {
  return new Promise((resolve, reject) => {
    const started = performance.now();
    const client = url.protocol === "https:" ? https : http;
    const req = client.get(
      url,
      {
        lookup: allowLocal ? undefined : guardedLookup,
        signal,
        timeout: 10_000,
        headers: {
          "user-agent": "launch-check/1.0",
          accept: "text/html,application/xhtml+xml,*/*;q=0.8",
          "accept-encoding": "gzip, br",
        },
      },
      (res) => {
        const ms = Math.round(performance.now() - started);
        const headers: Record<string, string> = {};
        for (const [name, value] of Object.entries(res.headers))
          if (value !== undefined) headers[name] = Array.isArray(value) ? value.join(", ") : value;

        const encoding = headers["content-encoding"];
        const stream =
          encoding === "gzip" ? res.pipe(zlib.createGunzip())
          : encoding === "br" ? res.pipe(zlib.createBrotliDecompress())
          : res;

        const chunks: Buffer[] = [];
        let size = 0;
        const done = () => {
          resolve({ url: url.href, status: res.statusCode ?? 0, headers, body: Buffer.concat(chunks).toString("utf8"), ms });
          req.destroy();
        };
        stream.on("data", (chunk: Buffer) => {
          // the limit counts unpacked bytes, so a tiny zip can't fill the memory
          chunks.push(chunk.subarray(0, maxBytes - size));
          size += chunk.length;
          if (size >= maxBytes) done();
        });
        stream.on("end", done);
        stream.on("error", reject);
        res.on("error", reject);
      },
    );
    req.on("timeout", () => req.destroy(new CheckError("The site took more than 10 seconds to answer.")));
    req.on("error", reject);
  });
}
