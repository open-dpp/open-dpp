import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getModelToken, MongooseModule } from "@nestjs/mongoose";
import type { Model } from "mongoose";
import { Test, TestingModule } from "@nestjs/testing";
import { EnvModule, EnvService } from "@open-dpp/env";
import { generateMongoConfig } from "../../../database/config";
import { InstanceSettings } from "../../domain/instance-settings";
import {
  type InstanceSettingsDocument,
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

  describe("Challenge Mode settings", () => {
    const SETTINGS_BEFORE_CHALLENGE_MODE = {
      _id: "settings-before-challenge-mode",
      signupEnabled: true,
      organizationCreationEnabled: true,
      organizationCreationRequiresVerifiedEmail: true,
      permalinkBaseUrl: null,
      _schemaVersion: "1.4.0",
    };

    function challengeModeSettingsOf(settings: InstanceSettings) {
      const {
        challengeModeEnabled,
        challengeRecordingController,
        challengePrivacyNoticeUrl,
        challengeReplayRetentionDays,
      } = settings.toResponse();
      return {
        challengeModeEnabled,
        challengeRecordingController,
        challengePrivacyNoticeUrl,
        challengeReplayRetentionDays,
      };
    }

    it("round-trips all four through MongoDB", async () => {
      await repository.save(
        InstanceSettings.create({
          challengeModeEnabled: { value: true },
          challengeRecordingController: { value: "Nordwerk GmbH, Hauptstr. 1" },
          challengePrivacyNoticeUrl: { value: "https://nordwerk.example/privacy" },
          challengeReplayRetentionDays: { value: 30 },
        }),
      );

      const found = await repository.findOne();

      expect(challengeModeSettingsOf(found!)).toEqual({
        challengeModeEnabled: { value: true },
        challengeRecordingController: { value: "Nordwerk GmbH, Hauptstr. 1" },
        challengePrivacyNoticeUrl: { value: "https://nordwerk.example/privacy" },
        challengeReplayRetentionDays: { value: 30 },
      });
    });

    it("reads settings stored before Challenge Mode existed as off, not set up, 90 days", async () => {
      await model.collection.insertOne(SETTINGS_BEFORE_CHALLENGE_MODE as never);

      const found = await repository.findOne();

      expect(found!.organizationCreationRequiresVerifiedEmail.value).toBe(true);
      expect(challengeModeSettingsOf(found!)).toEqual({
        challengeModeEnabled: { value: false },
        challengeRecordingController: { value: null },
        challengePrivacyNoticeUrl: { value: null },
        challengeReplayRetentionDays: { value: 90 },
      });
    });

    it("keeps those defaults when such settings are saved again", async () => {
      await model.collection.insertOne(SETTINGS_BEFORE_CHALLENGE_MODE as never);
      const stored = await repository.findOne();

      await repository.save(stored!.update({ signupEnabled: false }));
      const found = await repository.findOne();

      expect(found!.signupEnabled.value).toBe(false);
      expect(challengeModeSettingsOf(found!)).toEqual({
        challengeModeEnabled: { value: false },
        challengeRecordingController: { value: null },
        challengePrivacyNoticeUrl: { value: null },
        challengeReplayRetentionDays: { value: 90 },
      });
    });
  });
});
