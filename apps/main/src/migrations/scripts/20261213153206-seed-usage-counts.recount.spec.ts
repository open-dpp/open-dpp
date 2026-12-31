import type { TestingModule } from "@nestjs/testing";
import type { Auth } from "better-auth";
import type { Connection } from "mongoose";
import { Buffer } from "node:buffer";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { EventEmitterModule } from "@nestjs/event-emitter";
import { getConnectionToken, MongooseModule } from "@nestjs/mongoose";
import { Test } from "@nestjs/testing";
import { PolicyKeyList } from "@open-dpp/dto";
import { EnvModule, EnvService } from "@open-dpp/env";
import { BetterAuthHelper } from "../../../test/better-auth-helper";
import { expectUsageToEqualRecount } from "../../../test/usage.for.test";
import { EnvironmentService } from "../../aas/presentation/environment.service";
import { generateMongoConfig } from "../../database/config";
import { EmailService } from "../../email/email.service";
import { AuthModule } from "../../identity/auth/auth.module";
import { AUTH } from "../../identity/auth/auth.provider";
import { UsersService } from "../../identity/users/application/services/users.service";
import { UsersModule } from "../../identity/users/users.module";
import { MediaService } from "../../media/infrastructure/media.service";
import { PassportService } from "../../passports/application/services/passport.service";
import { PassportsModule } from "../../passports/passports.module";
import { LIMITS_COLLECTION } from "../../policy/infrastructure/limit.schema";
import { SeedUsageCountsMigration } from "./20261213153206-seed-usage-counts";

// S3 is replaced by a bucket that accepts every object; everything else is real.
vi.mock("minio", () => ({
  // `new Client(...)` needs a constructible implementation, not an arrow function.
  Client: vi.fn(function () {
    return {
      bucketExists: async () => true,
      putObject: async () => ({ etag: "etag", versionId: null }),
      removeObject: async () => undefined,
    };
  }),
  S3Error: class S3Error extends Error {},
}));

const MEGABYTE = 1024 * 1024;
const { PASSPORT_CREATE_LIMIT, MEDIA_STORAGE_LIMIT, ORGANIZATION_MEMBER_LIMIT } = PolicyKeyList;
const MINIMAL_PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");

/**
 * The migration counts with queries of its own, on the raw collections. This test holds them
 * against the usage sources of the modules, which a Recount goes through: both must find the
 * same Usage for data the app itself wrote.
 */
describe("SeedUsageCountsMigration and the usage sources of the app", () => {
  let module: TestingModule;
  let migration: SeedUsageCountsMigration;
  let connection: Connection;
  const betterAuthHelper = new BetterAuthHelper();

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [
        EnvModule.forRoot(),
        EventEmitterModule.forRoot(),
        MongooseModule.forRootAsync({
          imports: [EnvModule],
          useFactory: (configService: EnvService) => generateMongoConfig(configService),
          inject: [EnvService],
        }),
        AuthModule,
        UsersModule,
        PassportsModule,
      ],
      providers: [SeedUsageCountsMigration],
    })
      .overrideProvider(EmailService)
      .useValue({ send: vi.fn() })
      .compile();
    await module.init();

    migration = module.get(SeedUsageCountsMigration);
    connection = module.get(getConnectionToken());
    betterAuthHelper.init(module.get(UsersService), module.get<Auth>(AUTH));
  });

  afterAll(async () => {
    await module.close();
  });

  it("stores the usage a recount finds, for limits that had none or a wrong one", async () => {
    const { org, user } = await betterAuthHelper.createOrganizationAndUserWithCookie();
    const environmentService = module.get(EnvironmentService, { strict: false });
    const passportService = module.get(PassportService);
    for (let created = 0; created < 2; created++) {
      await passportService.createAndPersistPassport(
        org.id,
        await environmentService.createEnvironment({ assetAdministrationShells: [{}] }, false),
      );
    }
    const mediaService = module.get(MediaService, { strict: false });
    await mediaService.uploadMedia("a.pdf", MINIMAL_PDF, user.id, org.id);
    await mediaService.uploadMedia("b.pdf", MINIMAL_PDF, user.id, org.id);
    // What the previous release leaves behind: limits without a usage, and one that is wrong.
    // Passports had a limit then, which a later migration turned into a yearly quota.
    const limits = connection.collection(LIMITS_COLLECTION);
    await limits.updateMany({ organizationId: org.id }, { $unset: { count: "" } });
    await limits.insertOne({
      _schemaVersion: "1.1.0",
      organizationId: org.id,
      key: PASSPORT_CREATE_LIMIT,
      limit: 0,
      count: 99,
    });
    expect(await limits.countDocuments({ organizationId: org.id })).toBe(3);

    await migration.up();

    expect(await limits.findOne({ organizationId: org.id, key: PASSPORT_CREATE_LIMIT })).toEqual(
      expect.objectContaining({ count: 2 }),
    );
    await expectUsageToEqualRecount(
      module,
      org.id,
      MEDIA_STORAGE_LIMIT,
      (2 * MINIMAL_PDF.length) / MEGABYTE,
    );
    await expectUsageToEqualRecount(module, org.id, ORGANIZATION_MEMBER_LIMIT, 1);
  });
});
