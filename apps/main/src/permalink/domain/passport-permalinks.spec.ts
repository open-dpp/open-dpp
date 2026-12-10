import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { ConflictError, NotFoundError, ValueError } from "@open-dpp/exception";
import { PassportPermalinks } from "./passport-permalinks";
import { Permalink } from "./permalink";

describe("PassportPermalinks", () => {
  const passportId = randomUUID();
  const permalink = () => Permalink.create({ passportId });

  it("rejects a permalink of another passport", () => {
    const foreign = Permalink.create({ passportId: randomUUID() });

    expect(() => PassportPermalinks.create(passportId, true, [permalink(), foreign])).toThrow(
      ValueError,
    );
  });

  describe("add", () => {
    const ids = (permalinks: Permalink[]) => permalinks.map((p) => [p.id, p.isOfficial]);

    it("makes the first permalink official, whatever was requested", () => {
      const added = permalink();

      for (const isDraft of [true, false]) {
        const permalinks = PassportPermalinks.create(passportId, isDraft, []);

        expect(ids(permalinks.add(added))).toEqual([[added.id, true]]);
        expect(ids(permalinks.add(added, { makeOfficial: false }))).toEqual([[added.id, true]]);
      }
    });

    it("makes a permalink official when the passport has permalinks but none is official", () => {
      const added = permalink();

      const changes = PassportPermalinks.create(passportId, false, [permalink()]).add(added, {});

      expect(ids(changes)).toEqual([[added.id, true]]);
    });

    it.each([
      ["omitted", undefined],
      ["true", true],
    ])(
      "moves the flag to the new permalink on a draft when makeOfficial is %s",
      (_, makeOfficial) => {
        const official = permalink().withOfficial();
        const added = permalink();

        const changes = PassportPermalinks.create(passportId, true, [official]).add(added, {
          makeOfficial,
        });

        expect(ids(changes)).toEqual([
          [official.id, false],
          [added.id, true],
        ]);
      },
    );

    it("keeps the current official permalink on a draft when makeOfficial is false", () => {
      const official = permalink().withOfficial();
      const added = permalink();

      const changes = PassportPermalinks.create(passportId, true, [official]).add(added, {
        makeOfficial: false,
      });

      expect(ids(changes)).toEqual([[added.id, false]]);
    });

    it("keeps the current official permalink when the passport is not a draft", () => {
      const official = permalink().withOfficial().withPublishedUrl("https://example.com/p/a");
      const permalinks = PassportPermalinks.create(passportId, false, [official]);

      for (const makeOfficial of [undefined, false]) {
        const added = permalink();
        expect(ids(permalinks.add(added, { makeOfficial }))).toEqual([[added.id, false]]);
      }
    });

    it("refuses to take the flag when the passport is not a draft", () => {
      const official = permalink().withOfficial().withPublishedUrl("https://example.com/p/a");
      const permalinks = PassportPermalinks.create(passportId, false, [official]);

      expect(() => permalinks.add(permalink(), { makeOfficial: true })).toThrow(ConflictError);
    });

    it("does not take the flag without options, such as a system-created permalink", () => {
      const official = permalink().withOfficial();
      const added = permalink();

      const changes = PassportPermalinks.create(passportId, true, [official]).add(added);

      expect(ids(changes)).toEqual([[added.id, false]]);
    });

    it("rejects a permalink of another passport", () => {
      const foreign = Permalink.create({ passportId: randomUUID() });

      expect(() => PassportPermalinks.create(passportId, true, []).add(foreign)).toThrow(
        ValueError,
      );
    });
  });

  describe("makeOfficial", () => {
    it("returns the demoted permalink before the promoted one, so saving in order is safe", () => {
      const official = permalink().withOfficial();
      const other = permalink();

      const changes = PassportPermalinks.create(passportId, true, [other, official]).makeOfficial(
        other.id,
      );

      expect(changes.map((p) => [p.id, p.isOfficial])).toEqual([
        [official.id, false],
        [other.id, true],
      ]);
    });

    it("only promotes when no permalink is official yet", () => {
      const target = permalink();

      const changes = PassportPermalinks.create(passportId, true, [target]).makeOfficial(target.id);

      expect(changes.map((p) => [p.id, p.isOfficial])).toEqual([[target.id, true]]);
    });

    it("changes nothing when the permalink is already official", () => {
      const official = permalink().withOfficial();

      expect(
        PassportPermalinks.create(passportId, true, [official]).makeOfficial(official.id),
      ).toEqual([]);
    });

    it("rejects a permalink the passport does not have", () => {
      const permalinks = PassportPermalinks.create(passportId, true, [permalink()]);

      expect(() => permalinks.makeOfficial(randomUUID())).toThrow(NotFoundError);
    });

    it("refuses to move the flag when the passport is not a draft", () => {
      const official = permalink().withOfficial();
      const other = permalink();
      const permalinks = PassportPermalinks.create(passportId, false, [official, other]);

      expect(() => permalinks.makeOfficial(other.id)).toThrow(ConflictError);
      expect(() => permalinks.makeOfficial(official.id)).toThrow(ConflictError);
    });

    it("refuses to move the flag away from a published permalink", () => {
      const published = permalink().withOfficial().withPublishedUrl("https://example.com/p/a");
      const other = permalink();
      const permalinks = PassportPermalinks.create(passportId, true, [published, other]);

      expect(() => permalinks.makeOfficial(other.id)).toThrow(ConflictError);
    });
  });

  describe("remove", () => {
    const createdAt = (day: number) =>
      Permalink.fromPlain({
        ...permalink().toPlain(),
        createdAt: new Date(Date.UTC(2026, 0, day)).toISOString(),
      });

    it("changes nothing else when the removed permalink is not the official one", () => {
      const official = permalink().withOfficial();
      const other = permalink();
      const permalinks = PassportPermalinks.create(passportId, true, [official, other]);

      expect(permalinks.remove(other.id)).toEqual([]);
    });

    it("moves the flag to the newest remaining permalink, whatever the given order", () => {
      const official = createdAt(4).withOfficial();
      const oldest = createdAt(1);
      const newest = createdAt(3);
      const middle = createdAt(2);
      const permalinks = PassportPermalinks.create(passportId, true, [
        newest,
        official,
        oldest,
        middle,
      ]);

      expect(permalinks.remove(official.id).map((p) => [p.id, p.isOfficial])).toEqual([
        [newest.id, true],
      ]);
    });

    it("refuses to remove the last permalink", () => {
      const only = permalink().withOfficial();
      const permalinks = PassportPermalinks.create(passportId, true, [only]);

      expect(() => permalinks.remove(only.id)).toThrow(ConflictError);
    });

    it("refuses to remove a published permalink", () => {
      const published = permalink().withPublishedUrl("https://example.com/p/a");
      const permalinks = PassportPermalinks.create(passportId, true, [published, permalink()]);

      expect(() => permalinks.remove(published.id)).toThrow(ConflictError);
    });

    it("rejects a permalink the passport does not have", () => {
      const permalinks = PassportPermalinks.create(passportId, true, [permalink(), permalink()]);

      expect(() => permalinks.remove(randomUUID())).toThrow(NotFoundError);
    });
  });
});
