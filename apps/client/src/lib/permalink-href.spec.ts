import { describe, expect, it } from "vitest";
import { permalinkHrefOf } from "./permalink-href.ts";

const permalink = { id: "permalink-1", publicUrl: "https://passports.example.com/my-product" };

describe("permalinkHrefOf", () => {
  it("leads to the public URL of a published passport", () => {
    expect(permalinkHrefOf({ ...permalink, publishedUrl: permalink.publicUrl })).toBe(
      "https://passports.example.com/my-product",
    );
  });

  it.each([null, undefined])(
    "opens a draft on this instance (published URL: %s)",
    (publishedUrl) => {
      expect(permalinkHrefOf({ ...permalink, publishedUrl })).toBe("/p/permalink-1");
    },
  );
});
