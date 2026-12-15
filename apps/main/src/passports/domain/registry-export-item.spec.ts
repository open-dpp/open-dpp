import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { PermalinkKind } from "@open-dpp/dto";
import { gs1DataAttributesPlainFactory } from "@open-dpp/testing";
import { Permalink } from "../../permalink/domain/permalink";
import { RegistryExportItem } from "./registry-export-item";

function openDpp(createdAt: Date, url: string | null = `https://open-dpp.example/${randomUUID()}`) {
  const permalink = Permalink.create({ passportId: randomUUID(), createdAt });
  return url ? permalink.withPublishedUrl(url) : permalink;
}

function gs1(createdAt: Date, url: string | null = `https://gs1.example/${randomUUID()}`) {
  const permalink = Permalink.create({
    passportId: randomUUID(),
    kind: PermalinkKind.GS1_LINK,
    uniqueProductIdentifierId: randomUUID(),
    gs1DataAttributes: gs1DataAttributesPlainFactory.build(),
    createdAt,
  });
  return url ? permalink.withPublishedUrl(url) : permalink;
}

describe("registryExportItem.fromPermalinks", () => {
  it("returns undefined without permalinks", () => {
    expect(RegistryExportItem.fromPermalinks([])).toBeUndefined();
  });

  it("uses the official permalink, whatever its age and kind", () => {
    const older = gs1(new Date("2026-01-01"), "https://gs1.example/older");
    const official = openDpp(new Date("2026-02-01"), "https://a.example/official").withOfficial();
    const newer = openDpp(new Date("2026-03-01"), "https://a.example/newer");

    expect(
      RegistryExportItem.fromPermalinks([older, official, newer])?.uniqueProductIdentifier,
    ).toBe("https://a.example/official");
  });

  it("uses an official gs1-link permalink", () => {
    const official = gs1(new Date("2026-02-01"), "https://gs1.example/official").withOfficial();

    expect(
      RegistryExportItem.fromPermalinks([openDpp(new Date("2026-01-01")), official])
        ?.uniqueProductIdentifier,
    ).toBe("https://gs1.example/official");
  });

  it("returns undefined when no permalink is official, without substituting one", () => {
    expect(RegistryExportItem.fromPermalinks([openDpp(new Date("2026-01-01"))])).toBeUndefined();
  });

  it("returns undefined when the official permalink is not published, without substituting one", () => {
    expect(
      RegistryExportItem.fromPermalinks([
        openDpp(new Date("2026-01-01")),
        openDpp(new Date("2026-02-01"), null).withOfficial(),
      ]),
    ).toBeUndefined();
  });

  it("serializes to the registry item shape", () => {
    expect(RegistryExportItem.create({ uniqueProductIdentifier: "u" }).toPlain()).toEqual({
      uniqueProductIdentifier: "u",
    });
  });
});
