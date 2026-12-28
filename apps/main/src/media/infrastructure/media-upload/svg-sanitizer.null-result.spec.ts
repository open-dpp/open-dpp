import { Buffer } from "node:buffer";
import { describe, expect, it, vi } from "vitest";
import { ValueError } from "@open-dpp/exception";
import { sanitizeSvg } from "./svg-sanitizer";

// DOMPurify types the result of RETURN_DOM_FRAGMENT as nullable. The library returns null only
// for text it cannot parse, never for the element the sanitizer passes, hence the stand-in.
vi.mock("dompurify", () => ({
  default: () => ({ addHook: () => undefined, sanitize: () => null }),
}));

describe("sanitizeSvg, when DOMPurify returns no fragment", () => {
  it("rejects the image", () => {
    const input = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>`);

    expect(() => sanitizeSvg(input)).toThrow(ValueError);
    expect(() => sanitizeSvg(input)).toThrow(
      "The SVG image has no content left after removing unsafe parts.",
    );
  });
});
