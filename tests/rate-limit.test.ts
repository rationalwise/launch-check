import { expect, it } from "vitest";
import { allow } from "@/lib/rate-limit";

it("allows 10 checks a minute for each visitor", () => {
  const tries = Array.from({ length: 11 }, () => allow("a", 1_000));
  expect(tries.filter(Boolean)).toHaveLength(10);
  expect(allow("b", 1_000)).toBe(true);
  expect(allow("a", 62_000)).toBe(true);
});
