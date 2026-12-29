import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getModelToken, MongooseModule } from "@nestjs/mongoose";
import type { Model } from "mongoose";
import { Test, TestingModule } from "@nestjs/testing";
import { EnvModule, EnvService } from "@open-dpp/env";
import { generateMongoConfig } from "../../../database/config";
import { InstanceSettings } from "../../domain/instance-settings";
import {
  type InstanceSettingsDocument,
  InstanceSettingsDocVersion,
  InstanceSettingsMongooseSchema,
  InstanceSettingsSchema,
} from "../schemas/instance-settings.schema";
import { InstanceSettingsRepository } from "./instance-settings.repository";

describe("InstanceSettingsRepository", () => {
  let repository: InstanceSettingsRepository;
  let module: TestingModule;
  let model: Model<InstanceSettingsDocument>;

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [
        EnvModule.forRoot(),
        MongooseModule.forRootAsync({
          imports: [EnvModule],
          useFactory: (configService: EnvService) => ({
            ...generateMongoConfig(configService),
          }),
          inject: [EnvService],
        }),
        MongooseModule.forFeature([
          { name: InstanceSettingsSchema.name, schema: InstanceSettingsMongooseSchema },
        ]),
      ],
      providers: [InstanceSettingsRepository],
    }).compile();

    repository = module.get<InstanceSettingsRepository>(InstanceSettingsRepository);
    model = module.get<Model<InstanceSettingsDocument>>(getModelToken(InstanceSettingsSchema.name));
  });

  // an instance has one settings document, and findOne() reads whichever comes first
  beforeEach(async () => {
    await model.deleteMany({});
  });

  afterAll(async () => {
    await module.close();
  });

  it("round-trips the permalinkBaseUrl through MongoDB", async () => {
    const settings = InstanceSettings.create({
      permalinkBaseUrl: { value: "https://id.acme.com" },
    });

    await repository.save(settings);
    const found = await repository.findOne();

    expect(found).not.toBeNull();
    expect(found!.permalinkBaseUrl.value).toBe("https://id.acme.com");
  });

  it("round-trips mailEnabled=false through MongoDB", async () => {
    await repository.save(InstanceSettings.create({ mailEnabled: { value: false } }));
    const found = await repository.findOne();

    expect(found!.mailEnabled.value).toBe(false);
  });

  it("persists documents with schema version 1.5.0", async () => {
    await repository.save(InstanceSettings.create());

    const raw = await model.findOne().lean();

    expect(raw?._schemaVersion).toBe(InstanceSettingsDocVersion.v1_5_0);
  });

  it("reads settings stored before mailEnabled existed as sending mail", async () => {
    await model.collection.insertOne({
      _id: "legacy-settings",
      signupEnabled: true,
      organizationCreationEnabled: true,
      organizationCreationRequiresVerifiedEmail: true,
      permalinkBaseUrl: null,
      _schemaVersion: "1.4.0",
    } as never);

    const found = await repository.findOne();

    expect(found!.mailEnabled.value).toBe(true);
    expect(found!.organizationCreationRequiresVerifiedEmail.value).toBe(true);
  });

  it("round-trips the verified email requirement for organization creation", async () => {
    const settings = InstanceSettings.create({
      organizationCreationRequiresVerifiedEmail: { value: true },
    });

    await repository.save(settings);
    const found = await repository.findOne();

    expect(found!.organizationCreationRequiresVerifiedEmail.value).toBe(true);
  });

  it("reads settings stored before the verified email requirement existed as not requiring it", async () => {
    await model.collection.insertOne({
      _id: "legacy-settings",
      signupEnabled: false,
      organizationCreationEnabled: true,
      permalinkBaseUrl: null,
      _schemaVersion: "1.3.0",
    } as never);

    const found = await repository.findOne();

    expect(found!.id).toBe("legacy-settings");
    expect(found!.signupEnabled.value).toBe(false);
    expect(found!.organizationCreationRequiresVerifiedEmail.value).toBe(false);
  });

  it("keeps the verified email requirement off when legacy settings are saved again", async () => {
    await model.collection.insertOne({
      _id: "legacy-settings",
      signupEnabled: true,
      organizationCreationEnabled: true,
      permalinkBaseUrl: null,
      _schemaVersion: "1.3.0",
    } as never);
    const legacy = await repository.findOne();

    await repository.save(legacy!.update({ signupEnabled: false }));
    const found = await repository.findOne();

    expect(found!.signupEnabled.value).toBe(false);
    expect(found!.organizationCreationRequiresVerifiedEmail.value).toBe(false);
  });
});
