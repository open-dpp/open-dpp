import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getConnectionToken, MongooseModule } from "@nestjs/mongoose";
import { Test, TestingModule } from "@nestjs/testing";
import { EnvModule, EnvService } from "@open-dpp/env";
import { Connection } from "mongoose";
import { generateMongoConfig } from "../../database/config";
import { expectMigrationToBeIdempotent } from "../../../test/utils.for.test";
import { CreateSessionIndexesMigration } from "./20261130093941-create-session-indexes";

const EXPECTED_INDEXES = [
  { name: "_id_", key: { _id: 1 } },
  { name: "expiresAt_1", key: { expiresAt: 1 }, expireAfterSeconds: 0 },
  { name: "token_1", key: { token: 1 }, unique: true },
  { name: "userId_1", key: { userId: 1 } },
];

describe("CreateSessionIndexesMigration", () => {
  let module: TestingModule;
  let migration: CreateSessionIndexesMigration;
  let connection: Connection;

  // The session schema is not registered on purpose: Mongoose would build its indexes in the
  // background and race the index assertions.
  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [
        EnvModule.forRoot(),
        MongooseModule.forRootAsync({
          imports: [EnvModule],
          useFactory: (configService: EnvService) => generateMongoConfig(configService),
          inject: [EnvService],
        }),
      ],
      providers: [CreateSessionIndexesMigration],
    }).compile();

    migration = module.get(CreateSessionIndexesMigration);
    connection = module.get(getConnectionToken());
  });

  afterAll(async () => {
    await module.close();
  });

  beforeEach(async () => {
    await connection.dropDatabase();
  });

  const sessions = () => connection.collection("session");

  const indexes = async () => {
    const all = await sessions().indexes();
    return all
      .map(({ name, key, unique, expireAfterSeconds }) => ({
        name,
        key,
        ...(unique ? { unique } : {}),
        ...(expireAfterSeconds === undefined ? {} : { expireAfterSeconds }),
      }))
      .sort((a, b) => (a.name ?? "").localeCompare(b.name ?? ""));
  };

  /** A session collection as better-auth leaves it: documents, but only the _id index. */
  const createSessionCollection = async () => {
    await sessions().insertOne({
      _id: "session-1" as never,
      userId: "user-1",
      token: "token-1",
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  };

  it("creates the token, userId and TTL indexes and keeps the sessions", async () => {
    await createSessionCollection();

    await migration.up();

    expect(await indexes()).toEqual(EXPECTED_INDEXES);
    expect(await sessions().countDocuments()).toBe(1);
  });

  it("is idempotent", async () => {
    await createSessionCollection();

    await expectMigrationToBeIdempotent(migration, indexes);
  });

  it("creates the indexes without a session collection", async () => {
    await migration.up();

    expect(await indexes()).toEqual(EXPECTED_INDEXES);
  });

  it("keeps indexes that already have the right options", async () => {
    await createSessionCollection();
    await sessions().createIndex({ expiresAt: 1 }, { name: "session_ttl", expireAfterSeconds: 0 });

    await migration.up();

    expect(await indexes()).toEqual(
      EXPECTED_INDEXES.map((index) =>
        index.name === "expiresAt_1" ? { ...index, name: "session_ttl" } : index,
      ).sort((a, b) => a.name.localeCompare(b.name)),
    );
  });

  it("replaces indexes on the same fields with other options", async () => {
    await createSessionCollection();
    await sessions().createIndex({ token: 1 });
    await sessions().createIndex({ expiresAt: 1 }, { expireAfterSeconds: 3600 });

    await migration.up();

    expect(await indexes()).toEqual(EXPECTED_INDEXES);
  });
});
