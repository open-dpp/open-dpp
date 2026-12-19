import { beforeEach, describe, expect, it, vi } from "vitest";
import { Test, TestingModule } from "@nestjs/testing";
import { EnvService } from "@open-dpp/env";
import { ValueError } from "@open-dpp/exception";
import { InstanceSettings } from "../../domain/instance-settings";
import { InstanceSettingsRepository } from "../../infrastructure/adapters/instance-settings.repository";
import { InstanceSettingsService } from "./instance-settings.service";
import { SignupEnabledSetting } from "../../domain/signup-enabled-setting";
import { OrganizationCreationEnabledSetting } from "../../domain/organization-creation-enabled-setting";
import { PermalinkBaseUrlSetting } from "../../domain/permalink-base-url-setting";
import { OrganizationCreationRequiresVerifiedEmailSetting } from "../../domain/organization-creation-requires-verified-email-setting";

describe("InstanceSettingsService", () => {
  let service: InstanceSettingsService;
  let mockRepository: any;
  let mockEnvService: any;

  beforeEach(async () => {
    mockRepository = {
      findOne: vi.fn<() => Promise<InstanceSettings | null>>(),
      save: vi
        .fn<(s: InstanceSettings) => Promise<InstanceSettings>>()
        .mockImplementation(async (s: InstanceSettings) => s),
    };

    mockEnvService = {
      get: vi.fn<(key: string) => any>().mockReturnValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        InstanceSettingsService,
        { provide: InstanceSettingsRepository, useValue: mockRepository },
        { provide: EnvService, useValue: mockEnvService },
      ],
    }).compile();

    service = module.get<InstanceSettingsService>(InstanceSettingsService);
  });

  describe("getSettings — no env vars set", () => {
    it("should return existing DB settings with empty lockedFields", async () => {
      const existing = InstanceSettings.create({
        signupEnabled: { value: false },
        organizationCreationEnabled: { value: false },
      });
      mockRepository.findOne.mockResolvedValue(existing);

      const result = await service.getSettings();

      expect(result.signupEnabled.value).toBe(false);
      expect(result.signupEnabled.locked).toBeUndefined();

      expect(result.organizationCreationEnabled.value).toBe(false);
      expect(result.organizationCreationEnabled.locked).toBeUndefined();
    });

    it("should create default settings when no DB record exists", async () => {
      mockRepository.findOne.mockResolvedValue(null);

      const result = await service.getSettings();

      expect(result.signupEnabled.value).toBe(true);
      expect(result.signupEnabled.locked).toBeUndefined();

      expect(result.organizationCreationEnabled.value).toBe(true);
      expect(result.organizationCreationEnabled.locked).toBeUndefined();
      expect(mockRepository.save).toHaveBeenCalled();
    });
  });

  describe("getSettings — enforced env var set", () => {
    it("should override DB value with enforced env var", async () => {
      const existing = InstanceSettings.create({ signupEnabled: { value: true } });
      mockRepository.findOne.mockResolvedValue(existing);
      mockEnvService.get.mockImplementation((key: string) => {
        if (key === SignupEnabledSetting.ENV_NAME) return false;
        else if (key === OrganizationCreationEnabledSetting.ENV_NAME) return false;
        return undefined;
      });

      const result = await service.getSettings();

      expect(result.signupEnabled.value).toBe(false);
      expect(result.signupEnabled.locked).toBe(true);

      expect(result.organizationCreationEnabled.value).toBe(false);
      expect(result.organizationCreationEnabled.locked).toBe(true);
    });

    it("should mark signupEnabled as locked", async () => {
      mockRepository.findOne.mockResolvedValue(null);
      mockEnvService.get.mockImplementation((key: string) => {
        if (key === SignupEnabledSetting.ENV_NAME) return true;
        else if (key === OrganizationCreationEnabledSetting.ENV_NAME) return false;
        return undefined;
      });

      const result = await service.getSettings();

      expect(result.signupEnabled.locked).toBe(true);
      expect(result.organizationCreationEnabled.locked).toBe(true);
    });

    it("should apply OPEN_DPP_PERMALINK_BASE_URL env override and lock the setting", async () => {
      mockRepository.findOne.mockResolvedValue(InstanceSettings.create());
      mockEnvService.get.mockImplementation((key: string) => {
        if (key === PermalinkBaseUrlSetting.ENV_NAME) return "https://env.example.com/p";
        return undefined;
      });

      const result = await service.getSettings();

      expect(result.permalinkBaseUrl.value).toBe("https://env.example.com/p");
      expect(result.permalinkBaseUrl.locked).toBe(true);
    });

    it("locks the verified email requirement to its env variable, over the stored value", async () => {
      mockRepository.findOne.mockResolvedValue(
        InstanceSettings.create({ organizationCreationRequiresVerifiedEmail: { value: false } }),
      );
      mockEnvService.get.mockImplementation((key: string) =>
        key === OrganizationCreationRequiresVerifiedEmailSetting.ENV_NAME ? true : undefined,
      );

      const result = await service.getSettings();

      expect(result.organizationCreationRequiresVerifiedEmail.value).toBe(true);
      expect(result.organizationCreationRequiresVerifiedEmail.locked).toBe(true);
    });

    it("leaves the verified email requirement to the admin without its env variable", async () => {
      mockRepository.findOne.mockResolvedValue(
        InstanceSettings.create({ organizationCreationRequiresVerifiedEmail: { value: true } }),
      );

      const result = await service.getSettings();

      expect(result.organizationCreationRequiresVerifiedEmail.value).toBe(true);
      expect(result.organizationCreationRequiresVerifiedEmail.locked).toBeUndefined();
    });

    it("should leave permalinkBaseUrl unlocked when env is not set", async () => {
      mockRepository.findOne.mockResolvedValue(InstanceSettings.create());
      mockEnvService.get.mockReturnValue(undefined);

      const result = await service.getSettings();

      expect(result.permalinkBaseUrl.value).toBeNull();
      expect(result.permalinkBaseUrl.locked).toBeUndefined();
    });
  });

  describe("updateSettings", () => {
    it("should update settings when field is not locked", async () => {
      const existing = InstanceSettings.create({
        signupEnabled: { value: true },
        organizationCreationEnabled: { value: true },
      });
      mockRepository.findOne.mockResolvedValue(existing);

      const result = await service.updateSettings({
        signupEnabled: false,
        organizationCreationEnabled: false,
      });

      expect(result.signupEnabled.value).toBe(false);
      expect(result.organizationCreationEnabled.value).toBe(false);

      expect(mockRepository.save).toHaveBeenCalled();
    });

    it("should reject updates to locked fields with ValueError", async () => {
      const existing = InstanceSettings.create({
        signupEnabled: { value: true },
        organizationCreationEnabled: { value: true },
      });
      mockRepository.findOne.mockResolvedValue(existing);
      mockEnvService.get.mockImplementation((key: string) => {
        if (key === SignupEnabledSetting.ENV_NAME) return false;
        else if (key === OrganizationCreationEnabledSetting.ENV_NAME) return false;
        return undefined;
      });

      await expect(service.updateSettings({ signupEnabled: true })).rejects.toThrow(ValueError);
      await expect(service.updateSettings({ organizationCreationEnabled: true })).rejects.toThrow(
        ValueError,
      );
    });

    it("should include descriptive error message for locked fields", async () => {
      mockRepository.findOne.mockResolvedValue(InstanceSettings.create());
      mockEnvService.get.mockImplementation((key: string) => {
        if (key === SignupEnabledSetting.ENV_NAME) return false;
        else if (key === OrganizationCreationEnabledSetting.ENV_NAME) return false;
        return undefined;
      });

      await expect(service.updateSettings({ signupEnabled: true })).rejects.toThrow(
        "Cannot override signupEnabled when OPEN_DPP_INSTANCE_SIGNUP_ENABLED is set",
      );
      await expect(service.updateSettings({ organizationCreationEnabled: true })).rejects.toThrow(
        `Cannot override organizationCreationEnabled when ${OrganizationCreationEnabledSetting.ENV_NAME} is set`,
      );
    });
  });

  describe("updateSettings — verified email requirement", () => {
    it("stores the requirement an admin turns on", async () => {
      mockRepository.findOne.mockResolvedValue(InstanceSettings.create());

      const result = await service.updateSettings({
        organizationCreationRequiresVerifiedEmail: true,
      });

      expect(result.organizationCreationRequiresVerifiedEmail.value).toBe(true);
      const [stored] = mockRepository.save.mock.lastCall;
      expect(stored.toDatabase().organizationCreationRequiresVerifiedEmail).toBe(true);
    });

    it("rejects a change while the env variable is set", async () => {
      mockRepository.findOne.mockResolvedValue(InstanceSettings.create());
      mockEnvService.get.mockImplementation((key: string) =>
        key === OrganizationCreationRequiresVerifiedEmailSetting.ENV_NAME ? false : undefined,
      );

      await expect(
        service.updateSettings({ organizationCreationRequiresVerifiedEmail: true }),
      ).rejects.toThrow(ValueError);
      expect(mockRepository.save).not.toHaveBeenCalled();
    });
  });

  describe("updateSettings — while environment variables override stored values", () => {
    it("stores the change and leaves the overridden settings as the database holds them", async () => {
      const existing = InstanceSettings.loadFromDb({
        id: "settings-1",
        signupEnabled: true,
        organizationCreationEnabled: true,
        organizationCreationRequiresVerifiedEmail: true,
        permalinkBaseUrl: "https://stored.example.com",
        challengeModeEnabled: true,
        challengeRecordingController: "Stored GmbH",
        challengePrivacyNoticeUrl: null,
        challengeReplayRetentionDays: 30,
      });
      mockRepository.findOne.mockResolvedValue(existing);
      mockEnvService.get.mockImplementation((key: string) => {
        if (key === OrganizationCreationEnabledSetting.ENV_NAME) return false;
        if (key === OrganizationCreationRequiresVerifiedEmailSetting.ENV_NAME) return false;
        if (key === PermalinkBaseUrlSetting.ENV_NAME) return "https://env.example.com";
        if (key === "OPEN_DPP_INSTANCE_CHALLENGE_MODE_ENABLED") return false;
        if (key === "OPEN_DPP_INSTANCE_CHALLENGE_REPLAY_RETENTION_DAYS") return 14;
        return undefined;
      });

      const result = await service.updateSettings({ signupEnabled: false });

      const [stored] = mockRepository.save.mock.lastCall;
      expect(stored.toDatabase()).toEqual({
        id: "settings-1",
        signupEnabled: false,
        organizationCreationEnabled: true,
        organizationCreationRequiresVerifiedEmail: true,
        permalinkBaseUrl: "https://stored.example.com",
        challengeModeEnabled: true,
        challengeRecordingController: "Stored GmbH",
        challengePrivacyNoticeUrl: null,
        challengeReplayRetentionDays: 30,
      });
      expect(result.toResponse()).toEqual({
        id: "settings-1",
        signupEnabled: { value: false, locked: undefined },
        organizationCreationEnabled: { value: false, locked: true },
        organizationCreationRequiresVerifiedEmail: { value: false, locked: true },
        permalinkBaseUrl: { value: "https://env.example.com", locked: true },
        challengeModeEnabled: { value: false, locked: true },
        challengeRecordingController: { value: "Stored GmbH", locked: undefined },
        challengePrivacyNoticeUrl: { value: null, locked: undefined },
        challengeReplayRetentionDays: { value: 14, locked: true },
      });
    });
  });

  describe("Challenge Mode settings under environment variables", () => {
    function withEnv(values: Record<string, unknown>) {
      mockEnvService.get.mockImplementation((key: string) => values[key]);
    }

    it("switches Challenge Mode by OPEN_DPP_INSTANCE_CHALLENGE_MODE_ENABLED and locks it", async () => {
      mockRepository.findOne.mockResolvedValue(
        InstanceSettings.create({ challengeModeEnabled: { value: false } }),
      );
      withEnv({ OPEN_DPP_INSTANCE_CHALLENGE_MODE_ENABLED: true });

      const result = await service.getSettings();

      expect(result.toResponse().challengeModeEnabled).toEqual({ value: true, locked: true });
      await expect(service.updateSettings({ challengeModeEnabled: false })).rejects.toThrow(
        ValueError,
      );
      expect(mockRepository.save).not.toHaveBeenCalled();
    });

    it("names whoever records by OPEN_DPP_INSTANCE_CHALLENGE_RECORDING_CONTROLLER and locks it", async () => {
      mockRepository.findOne.mockResolvedValue(
        InstanceSettings.create({ challengeRecordingController: { value: "Stored GmbH" } }),
      );
      withEnv({ OPEN_DPP_INSTANCE_CHALLENGE_RECORDING_CONTROLLER: "Nordwerk GmbH" });

      const result = await service.getSettings();

      expect(result.toResponse().challengeRecordingController).toEqual({
        value: "Nordwerk GmbH",
        locked: true,
      });
      await expect(
        service.updateSettings({ challengeRecordingController: "Other GmbH" }),
      ).rejects.toThrow(ValueError);
    });

    it("links the privacy notice from OPEN_DPP_INSTANCE_CHALLENGE_PRIVACY_NOTICE_URL and locks it", async () => {
      mockRepository.findOne.mockResolvedValue(InstanceSettings.create());
      withEnv({ OPEN_DPP_INSTANCE_CHALLENGE_PRIVACY_NOTICE_URL: "https://nordwerk.example/p" });

      const result = await service.getSettings();

      expect(result.toResponse().challengePrivacyNoticeUrl).toEqual({
        value: "https://nordwerk.example/p",
        locked: true,
      });
      await expect(service.updateSettings({ challengePrivacyNoticeUrl: null })).rejects.toThrow(
        ValueError,
      );
    });

    it("keeps Replays as long as OPEN_DPP_INSTANCE_CHALLENGE_REPLAY_RETENTION_DAYS says and locks it", async () => {
      mockRepository.findOne.mockResolvedValue(
        InstanceSettings.create({ challengeReplayRetentionDays: { value: 30 } }),
      );
      withEnv({ OPEN_DPP_INSTANCE_CHALLENGE_REPLAY_RETENTION_DAYS: 14 });

      const result = await service.getSettings();

      expect(result.toResponse().challengeReplayRetentionDays).toEqual({ value: 14, locked: true });
      await expect(service.updateSettings({ challengeReplayRetentionDays: 60 })).rejects.toThrow(
        ValueError,
      );
    });
  });

  describe("hierarchy precedence", () => {
    it("enforced env > DB > hardcoded", async () => {
      // Enforced = false, DB = true → result should be false
      const existing = InstanceSettings.create({
        signupEnabled: { value: true },
        organizationCreationEnabled: { value: true },
      });
      mockRepository.findOne.mockResolvedValue(existing);
      mockEnvService.get.mockImplementation((key: string) => {
        if (key === SignupEnabledSetting.ENV_NAME) return false;
        else if (key === OrganizationCreationEnabledSetting.ENV_NAME) return false;
        return undefined;
      });

      const result = await service.getSettings();

      expect(result.signupEnabled.value).toBe(false);
      expect(result.signupEnabled.locked).toBe(true);
      expect(result.organizationCreationEnabled.value).toBe(false);
      expect(result.organizationCreationEnabled.locked).toBe(true);
    });

    it("hardcoded default when nothing else is set", async () => {
      // No DB, no env → result should be true (hardcoded)
      mockRepository.findOne.mockResolvedValue(null);
      mockEnvService.get.mockImplementation((key: string) => {
        if (key === SignupEnabledSetting.ENV_NAME) return undefined;
        else if (key === OrganizationCreationEnabledSetting.ENV_NAME) return undefined;
        return undefined;
      });

      const result = await service.getSettings();

      expect(result.signupEnabled.value).toBe(true);
      expect(result.organizationCreationEnabled.value).toBe(true);
    });
  });
});
