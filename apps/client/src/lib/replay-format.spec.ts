import { describe, expect, it } from "vitest";
import { formatElapsed } from "./replay-format.ts";

describe("formatElapsed", () => {
  it.each([
    [0, "0:00"],
    [65_400, "1:05"],
    [15 * 60_000, "15:00"],
    [3 * 3_600_000 + 4 * 60_000 + 9_000, "3:04:09"],
  ])("reads %i ms as %s", (ms, expected) => {
    expect(formatElapsed(ms)).toBe(expected);
  });
});
