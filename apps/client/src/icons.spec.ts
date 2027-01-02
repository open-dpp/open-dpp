import { icons as mingcute } from "@iconify-json/mingcute";
import { describe, expect, it } from "vitest";

/**
 * The icon classes are found by Tailwind in the source text and turned into CSS at build time.
 * A name the set does not have only prints a build warning and draws nothing, so the names are
 * checked here against the installed set.
 */
const sources = import.meta.glob<string>(["./**/*.{vue,ts}", "!./icons.spec.ts"], {
  query: "?raw",
  import: "default",
  eager: true,
});

const ICON_CLASS = /icon-\[([^\]]*)\]/g;
const ICON_NAME = /^mingcute--([a-z0-9-]+)$/;
/** `pi pi-trash`, `.pi-home`, `pi-spin`: a class of the icon font the client no longer loads. */
const PRIMEICONS_CLASS = /(?<![\w-])pi-[a-z][a-z-]*/g;

function occurrences(pattern: RegExp): { file: string; found: string; value: string }[] {
  return Object.entries(sources).flatMap(([file, text]) =>
    [...text.matchAll(pattern)].map((match) => ({ file, found: match[0], value: match[1] ?? "" })),
  );
}

function isMingCuteIcon(value: string): boolean {
  const name = ICON_NAME.exec(value)?.[1];
  return name !== undefined && (name in mingcute.icons || name in (mingcute.aliases ?? {}));
}

describe("icons", () => {
  it("should draw every icon from the installed MingCute set", () => {
    const used = occurrences(ICON_CLASS);
    expect(used.length, "the check found no icon class at all").toBeGreaterThan(0);

    const unknown = used
      .filter(({ value }) => !isMingCuteIcon(value))
      .map(({ file, found }) => `${file}: ${found}`);
    expect(unknown).toEqual([]);
  });

  it("should use no class of the PrimeIcons font, which is not loaded", () => {
    const leftovers = occurrences(PRIMEICONS_CLASS).map(({ file, found }) => `${file}: ${found}`);
    expect(leftovers).toEqual([]);
  });
});
