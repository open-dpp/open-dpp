import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { MongooseModule } from "@nestjs/mongoose";
import { Test, TestingModule } from "@nestjs/testing";
import { getConnectionToken } from "@nestjs/mongoose";
import { EnvModule, EnvService } from "@open-dpp/env";
import type { Connection } from "mongoose";
import { expectMigrationToBeIdempotent } from "../../../test/utils.for.test";
import { generateMongoConfig } from "../../database/config";
import { InstanceSettingsModule } from "../../instance-settings/instance-settings.module";
import { computePermalinkBaseUrlFallback } from "../../lib/permalink-fallback";
import { SetOfficialPermalinksMigration } from "./20261202113000-set-official-permalinks";

const GTIN = "04006381333931";

type Status = "Draft" | "Published" | "Archived";

describe("SetOfficialPermalinksMigration", () => {
  let module: TestingModule;
  let migration: SetOfficialPermalinksMigration;
  let connection: Connection;
  let instanceBaseUrl: string;

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [
        EnvModule.forRoot(),
        MongooseModule.forRootAsync({
          imports: [EnvModule],
          useFactory: (configService: EnvService) => generateMongoConfig(configService),
          inject: [EnvService],
        }),
        InstanceSettingsModule,
      ],
      providers: [SetOfficialPermalinksMigration],
    }).compile();

    migration = module.get(SetOfficialPermalinksMigration);
    connection = module.get(getConnectionToken());
    instanceBaseUrl = computePermalinkBaseUrlFallback(module.get(EnvService).get("OPEN_DPP_URL"));
  });

  afterAll(async () => {
    await module.close();
  });

  beforeEach(async () => {
    for (const name of [
      "permalinks",
      "passports",
      "unique_product_identifiers",
      "presentation_configurations",
      "branding",
    ]) {
      await connection.collection(name).deleteMany({});
    }
  });

  let clock = Date.UTC(2026, 0, 1);
  /** Every call is a later moment than the one before. */
  const nextDate = () => new Date((clock += 60_000));

  async function insertPassport(
    status: Status = "Draft",
    previousStatus: Status | null = null,
    organizationId = randomUUID(),
  ) {
    const _id = randomUUID();
    await connection.collection("passports").insertOne({
      _id: _id as never,
      organizationId,
      lastStatusChange: { previousStatus, currentStatus: status },
    });
    return { id: _id, organizationId };
  }

  async function insertPermalink(
    passportId: string | null,
    overrides: Record<string, unknown> = {},
  ): Promise<string> {
    const _id = randomUUID();
    const createdAt = nextDate();
    await connection.collection("permalinks").insertOne({
      _id: _id as never,
      _schemaVersion: "1.3.0",
      kind: "open-dpp",
      passportId,
      slug: null,
      baseUrl: null,
      publishedUrl: null,
      presentationConfigurationId: null,
      uniqueProductIdentifierId: null,
      gs1DataAttributes: null,
      createdAt,
      updatedAt: createdAt,
      ...overrides,
    });
    return _id;
  }

  async function insertGs1Permalink(passportId: string, overrides: Record<string, unknown> = {}) {
    const upiId = randomUUID();
    await connection.collection("unique_product_identifiers").insertOne({
      _id: upiId as never,
      referenceId: passportId,
      type: "GS1",
      parts: [{ key: "gtin", value: GTIN }],
    });
    return await insertPermalink(passportId, {
      kind: "gs1-link",
      uniqueProductIdentifierId: upiId,
      ...overrides,
    });
  }

  const find = (id: string) => connection.collection("permalinks").findOne({ _id: id as never });
  const permalinksOf = (passportId: string) =>
    connection.collection("permalinks").find({ passportId }).sort({ createdAt: 1 }).toArray();
  const officialIdsOf = async (passportId: string) =>
    (await permalinksOf(passportId)).filter((p) => p.isOfficial === true).map((p) => String(p._id));

  describe("a draft passport", () => {
    it("makes the oldest permalink official", async () => {
      const passport = await insertPassport();
      const oldest = await insertPermalink(passport.id);
      await insertPermalink(passport.id);
      await insertPermalink(passport.id);

      await migration.up();

      expect(await officialIdsOf(passport.id)).toEqual([oldest]);
      expect((await find(oldest))?.publishedUrl).toBeNull();
    });

    it("prefers the oldest gs1-link permalink over an older open-dpp one", async () => {
      const passport = await insertPassport();
      await insertPermalink(passport.id);
      const oldestGs1 = await insertGs1Permalink(passport.id);
      await insertGs1Permalink(passport.id);

      await migration.up();

      expect(await officialIdsOf(passport.id)).toEqual([oldestGs1]);
    });

    it("leaves a passport that already has an official permalink alone", async () => {
      const passport = await insertPassport();
      await insertPermalink(passport.id);
      const official = await insertPermalink(passport.id, { isOfficial: true });

      await migration.up();

      expect(await officialIdsOf(passport.id)).toEqual([official]);
    });

    it("creates no permalink for a passport without any", async () => {
      const passport = await insertPassport();

      await migration.up();

      expect(await permalinksOf(passport.id)).toEqual([]);
    });

    it("also handles a passport archived from a draft the same way", async () => {
      const passport = await insertPassport("Archived", "Draft");
      await insertPermalink(passport.id);
      const gs1 = await insertGs1Permalink(passport.id);

      await migration.up();

      expect(await officialIdsOf(passport.id)).toEqual([gs1]);
      expect((await permalinksOf(passport.id)).every((p) => p.publishedUrl === null)).toBe(true);
    });
  });

  describe.each([
    ["published", "Published", null],
    ["archived from published", "Archived", "Published"],
  ] as const)("a passport that was %s", (_, status, previousStatus) => {
    it("makes the oldest gs1-link among the frozen permalinks official and ignores unfrozen ones", async () => {
      const passport = await insertPassport(status, previousStatus);
      await insertPermalink(passport.id);
      await insertPermalink(passport.id, { publishedUrl: "https://a.example/p/1" });
      const frozenGs1 = await insertGs1Permalink(passport.id, {
        publishedUrl: "https://a.example/01/1",
      });
      await insertGs1Permalink(passport.id, { publishedUrl: "https://a.example/01/2" });
      await insertGs1Permalink(passport.id);

      await migration.up();

      expect(await officialIdsOf(passport.id)).toEqual([frozenGs1]);
    });

    it("makes the oldest frozen permalink official when none is a gs1-link", async () => {
      const passport = await insertPassport(status, previousStatus);
      const oldestUnfrozen = await insertPermalink(passport.id);
      const frozen = await insertPermalink(passport.id, { publishedUrl: "https://a.example/p/1" });
      await insertPermalink(passport.id, { publishedUrl: "https://a.example/p/2" });

      await migration.up();

      expect(await officialIdsOf(passport.id)).toEqual([frozen]);
      expect((await find(oldestUnfrozen))?.publishedUrl).toBeNull();
    });

    it("freezes the permalink it picks when none is frozen, by the instance base URL", async () => {
      const passport = await insertPassport(status, previousStatus);
      const oldest = await insertPermalink(passport.id);
      await insertPermalink(passport.id);

      await migration.up();

      expect(await officialIdsOf(passport.id)).toEqual([oldest]);
      expect((await find(oldest))?.publishedUrl).toBe(`${instanceBaseUrl}/${oldest}`);
      expect((await permalinksOf(passport.id)).filter((p) => p.publishedUrl !== null)).toHaveLength(
        1,
      );
    });

    it("freezes a slugged permalink with its slug and the organization's branding base URL", async () => {
      const passport = await insertPassport(status, previousStatus);
      await connection.collection("branding").insertOne({
        organizationId: passport.organizationId,
        permalinkBaseUrl: "https://dpp.acme.example/p",
      });
      const oldest = await insertPermalink(passport.id, { slug: "my-product" });

      await migration.up();

      expect((await find(oldest))?.publishedUrl).toBe("https://dpp.acme.example/p/my-product");
    });

    it("freezes a gs1-link permalink as a digital link of its identifier", async () => {
      const passport = await insertPassport(status, previousStatus);
      await insertPermalink(passport.id);
      const gs1 = await insertGs1Permalink(passport.id);

      await migration.up();

      expect(await officialIdsOf(passport.id)).toEqual([gs1]);
      expect((await find(gs1))?.publishedUrl).toMatch(new RegExp(`/01/${GTIN}$`));
    });

    it("creates a default official permalink, already frozen, when there is none", async () => {
      const passport = await insertPassport(status, previousStatus);
      const configId = randomUUID();
      await connection.collection("presentation_configurations").insertOne({
        _id: configId as never,
        referenceType: "passport",
        referenceId: passport.id,
      });

      await migration.up();

      const [created, ...others] = await permalinksOf(passport.id);
      expect(others).toEqual([]);
      expect(created).toMatchObject({
        kind: "open-dpp",
        passportId: passport.id,
        organizationId: passport.organizationId,
        presentationConfigurationId: configId,
        isOfficial: true,
        publishedUrl: `${instanceBaseUrl}/${created._id}`,
      });
    });

    it("creates the default permalink without a configuration when the passport has none", async () => {
      const passport = await insertPassport(status, previousStatus);

      await migration.up();

      const [created] = await permalinksOf(passport.id);
      expect(created.presentationConfigurationId).toBeNull();
      expect(created.isOfficial).toBe(true);
    });

    it("never changes a published URL", async () => {
      const passport = await insertPassport(status, previousStatus);
      const frozen = await insertPermalink(passport.id, { publishedUrl: "https://old.example/x" });

      await migration.up();

      expect((await find(frozen))?.publishedUrl).toBe("https://old.example/x");
    });
  });

  describe("a published passport with a permalink of an identifier that cannot be resolved", () => {
    it("skips that permalink and picks the next one", async () => {
      const passport = await insertPassport("Published");
      await insertPermalink(passport.id, {
        kind: "gs1-link",
        uniqueProductIdentifierId: randomUUID(),
      });
      const usable = await insertPermalink(passport.id);

      await migration.up();

      expect(await officialIdsOf(passport.id)).toEqual([usable]);
      expect((await find(usable))?.publishedUrl).toBe(`${instanceBaseUrl}/${usable}`);
    });
  });

  describe("legacy documents", () => {
    it("fills a missing passportId from the presentation configuration", async () => {
      const passport = await insertPassport();
      const configId = randomUUID();
      await connection.collection("presentation_configurations").insertOne({
        _id: configId as never,
        referenceType: "passport",
        referenceId: passport.id,
      });
      const legacy = await insertPermalink(null, { presentationConfigurationId: configId });
      await connection
        .collection("permalinks")
        .updateOne({ _id: legacy as never }, { $unset: { passportId: "" } });

      await migration.up();

      expect((await find(legacy))?.passportId).toBe(passport.id);
      expect(await officialIdsOf(passport.id)).toEqual([legacy]);
    });

    it("fills a missing passportId from the unique product identifier", async () => {
      const passport = await insertPassport();
      const upiId = randomUUID();
      await connection.collection("unique_product_identifiers").insertOne({
        _id: upiId as never,
        referenceId: passport.id,
        type: "GS1",
        parts: [{ key: "gtin", value: GTIN }],
      });
      const legacy = await insertPermalink(null, {
        kind: "gs1-link",
        uniqueProductIdentifierId: upiId,
      });

      await migration.up();

      expect((await find(legacy))?.passportId).toBe(passport.id);
      expect(await officialIdsOf(passport.id)).toEqual([legacy]);
    });

    it("reads a document of the legacy `presentation` kind as an open-dpp permalink", async () => {
      const passport = await insertPassport("Published");
      const legacy = await insertPermalink(passport.id, { kind: "presentation" });

      await migration.up();

      expect(await officialIdsOf(passport.id)).toEqual([legacy]);
      expect((await find(legacy))?.publishedUrl).toBe(`${instanceBaseUrl}/${legacy}`);
    });

    it("skips a permalink whose passport cannot be found", async () => {
      const orphan = await insertPermalink(null, { presentationConfigurationId: randomUUID() });
      const ofMissingPassport = await insertPermalink(randomUUID());

      await expect(migration.up()).resolves.toBeUndefined();

      expect((await find(orphan))?.isOfficial).not.toBe(true);
      expect((await find(ofMissingPassport))?.isOfficial).not.toBe(true);
    });
  });

  it("gives every passport exactly one official permalink, each by its own rule", async () => {
    const draft = await insertPassport();
    await insertPermalink(draft.id);
    await insertPermalink(draft.id);
    const published = await insertPassport("Published");
    await insertPermalink(published.id);
    const publishedWithout = await insertPassport("Published");

    await migration.up();

    expect(await officialIdsOf(draft.id)).toHaveLength(1);
    expect(await officialIdsOf(published.id)).toHaveLength(1);
    expect(await officialIdsOf(publishedWithout.id)).toHaveLength(1);
  });

  it("is idempotent", async () => {
    const draft = await insertPassport();
    await insertGs1Permalink(draft.id);
    await insertPermalink(draft.id);
    const published = await insertPassport("Published");
    await insertPermalink(published.id);
    await insertPassport("Published");
    await insertPermalink(null, { presentationConfigurationId: randomUUID() });

    await expectMigrationToBeIdempotent(migration, () =>
      connection.collection("permalinks").find().sort({ _id: 1 }).toArray(),
    );
  });

  it("succeeds without permalinks", async () => {
    await expect(migration.up()).resolves.toBeUndefined();
  });
});
