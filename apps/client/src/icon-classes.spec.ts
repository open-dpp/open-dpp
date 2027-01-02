import { icons as mingcute } from "@iconify-json/mingcute";
import { describe, expect, it } from "vitest";

/**
 * The icon classes are found by Tailwind in the source text and turned into CSS at build time.
 * A name the set does not have only prints a build warning and draws nothing, so the names are
 * checked here against the installed set.
 */
const sources = import.meta.glob<string>(["./**/*.{vue,ts}", "!./icon-classes.spec.ts"], {
  query: "?raw",
  import: "default",
  eager: true,
});

/** An icon class; the group is what stands between its brackets. */
const ICON_CLASS = /icon-\[([^\]]*)\]/g;
const MINGCUTE_NAME = /^mingcute--([a-z0-9-]+)$/;
/**
 * A class of the icon font the client no longer loads, also one that is put together at runtime.
 * The font's classes all begin with its two-letter prefix and a hyphen.
 */
const ICON_FONT_CLASS = /(?<![\w-])pi-\S{0,24}/g;

function matchesInSources(pattern: RegExp): { file: string; match: RegExpExecArray }[] {
  return Object.entries(sources).flatMap(([file, text]) =>
    [...text.matchAll(pattern)].map((match) => ({ file, match })),
  );
}

function isMingCuteIcon(inBrackets: string): boolean {
  const name = MINGCUTE_NAME.exec(inBrackets)?.[1];
  return (
    name !== undefined &&
    (Object.hasOwn(mingcute.icons, name) || Object.hasOwn(mingcute.aliases ?? {}, name))
  );
}

describe("icon classes", () => {
  it("should draw every icon from the installed MingCute set", () => {
    const used = matchesInSources(ICON_CLASS);
    expect(used.length, "the check found no icon class at all").toBeGreaterThan(0);

    const unknown = used
      .filter(({ match }) => !isMingCuteIcon(match[1]))
      .map(({ file, match }) => `${file}: ${match[0]}`);
    expect(unknown).toEqual([]);
  });

  it("should use no class of the PrimeIcons font, which is not loaded", () => {
    const leftovers = matchesInSources(ICON_FONT_CLASS).map(
      ({ file, match }) => `${file}: ${match[0]}`,
    );
    expect(leftovers).toEqual([]);
  });
});
