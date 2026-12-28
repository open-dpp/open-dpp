import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// The client guards its German texts the same way, see
// apps/client/src/translations/form-of-address.spec.ts. The templates write umlauts as entities.
const INFORMAL_PRONOUN = /(?<!\p{L})(du|dir|dich|dein(e[mnrs]?)?|euch|euer|eure[mnrs]?)(?!\p{L})/iu;

const INFORMAL_IMPERATIVE =
  /(?<!\p{L})(best&auml;tige|brich|erstelle|gib|klicke|kontaktiere|melde|nimm|&ouml;ffne|pr&uuml;fe|schlie&szlig;e|versuche)(?!\p{L})/iu;

const templatesDir = join(process.cwd(), "src/email/templates");
const germanTemplates = readdirSync(templatesDir).filter((file) => file.endsWith("-de.mjml"));

describe("form of address in the German mail templates", () => {
  it("finds the German templates", () => {
    expect(germanTemplates).not.toEqual([]);
  });

  it.each(germanTemplates)("addresses the user with Sie in %s", (file) => {
    const template = readFileSync(join(templatesDir, file), "utf8");

    expect(template).not.toMatch(INFORMAL_PRONOUN);
    expect(template).not.toMatch(INFORMAL_IMPERATIVE);
  });
});
