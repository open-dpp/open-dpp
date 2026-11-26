import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { ValueError } from "@open-dpp/exception";
import { PassportPermalinks } from "./passport-permalinks";
import { Permalink } from "./permalink";

describe("PassportPermalinks", () => {
  const passportId = randomUUID();
  const permalink = () => Permalink.create({ passportId });

  it("rejects a permalink of another passport", () => {
    const foreign = Permalink.create({ passportId: randomUUID() });

    expect(() => PassportPermalinks.create(passportId, [permalink(), foreign])).toThrow(ValueError);
  });

  describe("makeOfficial", () => {
    it("returns the demoted permalink before the promoted one, so saving in order is safe", () => {
      const official = permalink().withOfficial();
      const other = permalink();

      const changes = PassportPermalinks.create(passportId, [other, official]).makeOfficial(
        other.id,
      );

      expect(changes.map((p) => [p.id, p.isOfficial])).toEqual([
        [official.id, false],
        [other.id, true],
      ]);
    });

    it("only promotes when no permalink is official yet", () => {
      const target = permalink();

      const changes = PassportPermalinks.create(passportId, [target]).makeOfficial(target.id);

      expect(changes.map((p) => [p.id, p.isOfficial])).toEqual([[target.id, true]]);
    });

    it("changes nothing when the permalink is already official", () => {
      const official = permalink().withOfficial();

      expect(PassportPermalinks.create(passportId, [official]).makeOfficial(official.id)).toEqual(
        [],
      );
    });

    it("rejects a permalink the passport does not have", () => {
      const permalinks = PassportPermalinks.create(passportId, [permalink()]);

      expect(() => permalinks.makeOfficial(randomUUID())).toThrow(ValueError);
    });

    it("refuses to move the flag away from a published permalink", () => {
      const published = permalink().withOfficial().withPublishedUrl("https://example.com/p/a");
      const other = permalink();
      const permalinks = PassportPermalinks.create(passportId, [published, other]);

      expect(() => permalinks.makeOfficial(other.id)).toThrow(ValueError);
    });
  });
});
