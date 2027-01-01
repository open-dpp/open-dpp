import type { TestingModule } from "@nestjs/testing";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Model } from "mongoose";
import { MongooseModule, getModelToken } from "@nestjs/mongoose";
import { Test } from "@nestjs/testing";
import { EnvModule, EnvService } from "@open-dpp/env";
import { generateMongoConfig } from "../../database/config";
import { Limit } from "../domain/limit";
import { LimitRepository } from "./limit.repository";
import { LimitDoc, LimitSchema } from "./limit.schema";
import { PolicyKeyList } from "@open-dpp/dto";
import { PolicyDocSchemaVersion } from "./policy.schema";

describe("limitRepository", () => {
  let limitRepository: LimitRepository;
  let module: TestingModule;

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [
        EnvModule.forRoot(),
        MongooseModule.forRootAsync({
          imports: [EnvModule],
          useFactory: (envService: EnvService) => ({ ...generateMongoConfig(envService) }),
          inject: [EnvService],
        }),
        MongooseModule.forFeature([{ name: LimitDoc.name, schema: LimitSchema }]),
      ],
      providers: [LimitRepository],
    }).compile();

    limitRepository = module.get<LimitRepository>(LimitRepository);
  });

  it("should stamp the schema version on every saved document", async () => {
    const organizationId = randomUUID();

    await limitRepository.update(
      Limit.create({
        organizationId,
        key: PolicyKeyList.ORGANIZATION_MEMBER_LIMIT,
        limit: 5,
        count: 0,
      }),
    );

    const model = module.get<Model<LimitDoc>>(getModelToken(LimitDoc.name));
    const document = await model.findOne({ organizationId }).lean();
    expect(document?._schemaVersion).toBe(PolicyDocSchemaVersion.v1_1_0);
  });

  it("should save a limit and read it back", async () => {
    const organizationId = randomUUID();

    await limitRepository.update(
      Limit.create({
        organizationId,
        key: PolicyKeyList.ORGANIZATION_MEMBER_LIMIT,
        limit: 5,
        count: 0,
      }),
    );

    const found = await limitRepository.findOneByOrganizationIdAndKeyOrFail(
      organizationId,
      PolicyKeyList.ORGANIZATION_MEMBER_LIMIT,
    );
    expect(found?.getLimit()).toBe(5);
    expect(found?.getKey()).toBe(PolicyKeyList.ORGANIZATION_MEMBER_LIMIT);
    expect(found?.getOrganizationId()).toBe(organizationId);
  });

  it("should overwrite the limit of an existing organization and key pair", async () => {
    const organizationId = randomUUID();

    await limitRepository.update(
      Limit.create({
        organizationId,
        key: PolicyKeyList.ORGANIZATION_MEMBER_LIMIT,
        limit: 5,
        count: 0,
      }),
    );
    await limitRepository.update(
      Limit.create({
        organizationId,
        key: PolicyKeyList.ORGANIZATION_MEMBER_LIMIT,
        limit: 9,
        count: 0,
      }),
    );

    const all = await limitRepository.findAllByOrganizationId(organizationId);
    expect(all).toHaveLength(1);
    expect(all[0].getLimit()).toBe(9);
  });

  it("should keep limits of different keys and organizations apart", async () => {
    const organizationId = randomUUID();
    const otherOrganizationId = randomUUID();

    await limitRepository.update(
      Limit.create({
        organizationId,
        key: PolicyKeyList.ORGANIZATION_MEMBER_LIMIT,
        limit: 5,
        count: 0,
      }),
    );
    await limitRepository.update(
      Limit.create({
        organizationId,
        key: PolicyKeyList.MEDIA_STORAGE_LIMIT,
        limit: 200,
        count: 0,
      }),
    );
    await limitRepository.update(
      Limit.create({
        organizationId: otherOrganizationId,
        key: PolicyKeyList.ORGANIZATION_MEMBER_LIMIT,
        limit: 1,
        count: 0,
      }),
    );

    const all = await limitRepository.findAllByOrganizationId(organizationId);
    expect(all.map((limit) => limit.getLimit()).sort()).toEqual([200, 5].sort());

    const other = await limitRepository.findOneByOrganizationIdAndKeyOrFail(
      otherOrganizationId,
      PolicyKeyList.ORGANIZATION_MEMBER_LIMIT,
    );
    expect(other?.getLimit()).toBe(1);
  });

  it("should save the usage of a limit and read it back", async () => {
    const organizationId = randomUUID();

    await limitRepository.update(
      Limit.create({
        organizationId,
        key: PolicyKeyList.ORGANIZATION_MEMBER_LIMIT,
        limit: 5,
        count: 3,
      }),
    );

    const found = await limitRepository.findOneByOrganizationIdAndKeyOrFail(
      organizationId,
      PolicyKeyList.ORGANIZATION_MEMBER_LIMIT,
    );
    expect(found.getCount()).toBe(3);
  });

  it("should read a document without a usage as a limit that needs a recount", async () => {
    const organizationId = randomUUID();
    const model = module.get<Model<LimitDoc>>(getModelToken(LimitDoc.name));
    // as an older release stores it
    await model.collection.insertOne({
      _schemaVersion: PolicyDocSchemaVersion.v1_0_0,
      organizationId,
      key: PolicyKeyList.ORGANIZATION_MEMBER_LIMIT,
      limit: 5,
    });

    const found = await limitRepository.findOneByOrganizationIdAndKeyOrFail(
      organizationId,
      PolicyKeyList.ORGANIZATION_MEMBER_LIMIT,
    );

    expect(found.needsRecount()).toBe(true);
    expect(found.getLimit()).toBe(5);
  });

  it("should keep a document without a usage that way when only its limit changes", async () => {
    const organizationId = randomUUID();
    const model = module.get<Model<LimitDoc>>(getModelToken(LimitDoc.name));
    await model.collection.insertOne({
      _schemaVersion: PolicyDocSchemaVersion.v1_0_0,
      organizationId,
      key: PolicyKeyList.ORGANIZATION_MEMBER_LIMIT,
      limit: 5,
    });
    const found = await limitRepository.findOneByOrganizationIdAndKeyOrFail(
      organizationId,
      PolicyKeyList.ORGANIZATION_MEMBER_LIMIT,
    );

    const updated = await limitRepository.update(found.withLimit(9));

    expect(updated.getLimit()).toBe(9);
    expect(updated.needsRecount()).toBe(true);
    // the version tells that the document has no usage yet
    const document = await model.findOne({ organizationId }).lean();
    expect(document?._schemaVersion).toBe(PolicyDocSchemaVersion.v1_0_0);
  });

  it("should return undefined when no limit is stored", async () => {
    await expect(
      limitRepository.findOneByOrganizationIdAndKey(
        randomUUID(),
        PolicyKeyList.ORGANIZATION_MEMBER_LIMIT,
      ),
    ).resolves.toBeUndefined();
  });

  afterAll(async () => {
    await module.close();
  });
});
