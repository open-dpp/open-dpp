import { describe, expect, it } from "vitest";
import deDE from "./de-DE.json";
import { dePrimeVue } from "./primevue/de.ts";
import deZod from "./zod.de-DE.json";

// The German texts address the user with "Sie". An informal imperative often comes
// without a pronoun ("Bitte versuche es erneut"), so common ones are listed as well.
const INFORMAL_PRONOUN = /(?<!\p{L})(du|dir|dich|dein(e[mnrs]?)?|euch|euer|eure[mnrs]?)(?!\p{L})/iu;
const INFORMAL_IMPERATIVE =
  /(?:^|[.!?:,]\s+|(?<!\p{L})(?:bitte|und|oder)\s+)(bestätige|brich|erstelle|fordere|gib|klicke|kontaktiere|kopiere|lade|lege|lösche|melde|nimm|öffne|prüfe|scanne|stelle|überprüfe|versuche|wähle)(?!\p{L})/iu;

function textsOf(node: unknown, path: string): [string, string][] {
  if (typeof node === "string") return [[path, node]];
  if (node === null || typeof node !== "object") return [];
  return Object.entries(node).flatMap(([key, value]) => textsOf(value, `${path}.${key}`));
}

describe("form of address in the German texts", () => {
  it.each([
    ["de-DE.json", deDE],
    ["zod.de-DE.json", deZod],
    ["primevue/de.ts", dePrimeVue],
  ])("addresses the user with Sie in %s", (file, messages) => {
    const informal = textsOf(messages, file).filter(
      ([, text]) => INFORMAL_PRONOUN.test(text) || INFORMAL_IMPERATIVE.test(text),
    );

    expect(informal).toEqual([]);
  });
});
