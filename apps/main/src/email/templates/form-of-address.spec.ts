import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const INFORMAL_PRONOUN = /(?<!\p{L})(du|dir|dich|dein(e[mnrs]?)?|euch|euer|eure[mnrs]?)(?!\p{L})/iu;

const templatesDir = join(process.cwd(), "src/email/templates");
const germanTemplates = readdirSync(templatesDir).filter((file) => file.endsWith("-de.mjml"));

describe("form of address in the German mail templates", () => {
  it("finds the German templates", () => {
    expect(germanTemplates).not.toEqual([]);
  });

  it.each(germanTemplates)("addresses the user with Sie in %s", (file) => {
    expect(readFileSync(join(templatesDir, file), "utf8")).not.toMatch(INFORMAL_PRONOUN);
  });
});
