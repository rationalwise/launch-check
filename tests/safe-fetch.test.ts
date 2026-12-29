import http from "node:http";
import { PassThrough } from "node:stream";
import { afterEach, describe, expect, it, vi } from "vitest";
import { guardedLookup, isPrivateAddress, parseTarget, safeFetch } from "@/lib/safe-fetch";

afterEach(() => vi.restoreAllMocks());

describe("addresses it refuses", () => {
  it.each([
    "http://127.0.0.1", "http://2130706433", "http://0x7f.1", "http://10.0.0.5", "http://192.168.1.1",
    "http://169.254.169.254/latest/meta-data", "http://[::1]", "http://[::ffff:127.0.0.1]", "http://[fd00::1]",
    "http://localhost", "http://intranet", "https://example.com:8080", "https://me:secret@example.com", "file:///etc/passwd", "",
  ])("%s", (address) => {
    expect(() => parseTarget(address)).toThrow();
  });

  it("knows private from public", () => {
    for (const ip of ["100.64.0.1", "172.31.255.255", "::", "fe80::1", "2002:7f00:1::", "64:ff9b::7f00:1", "nonsense"]) expect(isPrivateAddress(ip), ip).toBe(true);
    for (const ip of ["93.184.215.14", "172.32.0.1", "2606:4700::1111"]) expect(isPrivateAddress(ip), ip).toBe(false);
  });

  it("refuses a name that points at a private address", async () => {
    const error = await new Promise((done) => guardedLookup("localhost", {}, (err) => done(err)));
    expect(String(error)).toMatch(/private network/);
  });

  it("refuses a public site that redirects to a private address", async () => {
    const get = vi.spyOn(http, "get").mockImplementation(((_url: URL, _options: object, reply: (res: unknown) => void) => {
      const res = Object.assign(new PassThrough(), { statusCode: 302, headers: { location: "http://169.254.169.254/" } });
      queueMicrotask(() => { reply(res); res.end(); });
      return Object.assign(new PassThrough(), { destroy() {} });
    }) as never);
    await expect(safeFetch("http://public.example/")).rejects.toThrow(/private network/);
    expect(get).toHaveBeenCalledTimes(1);
  });
});

it("adds https when it is left out", () => {
  expect(parseTarget(" myapp.com/start#top ").href).toBe("https://myapp.com/start");
});
