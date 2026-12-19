import { Injectable, Optional } from "@nestjs/common";
import { EventEmitter2 } from "@nestjs/event-emitter";
import { EnvService } from "@open-dpp/env";
import {
  INSTANCE_SETTINGS_UPDATED_EVENT,
  InstanceSettingsUpdatedEvent,
} from "../../domain/events/instance-settings-updated.event";
import { InstanceSettings, InstanceSettingsDbProps } from "../../domain/instance-settings";
import { InstanceSettingsRepository } from "../../infrastructure/adapters/instance-settings.repository";
import { SignupEnabledSetting } from "../../domain/signup-enabled-setting";
import { OrganizationCreationEnabledSetting } from "../../domain/organization-creation-enabled-setting";
import { OrganizationCreationRequiresVerifiedEmailSetting } from "../../domain/organization-creation-requires-verified-email-setting";
import { PermalinkBaseUrlSetting } from "../../domain/permalink-base-url-setting";
import { ChallengeModeEnabledSetting } from "../../domain/challenge-mode-enabled-setting";
import { ChallengeRecordingControllerSetting } from "../../domain/challenge-recording-controller-setting";
import { ChallengePrivacyNoticeUrlSetting } from "../../domain/challenge-privacy-notice-url-setting";
import { ChallengeReplayRetentionDaysSetting } from "../../domain/challenge-replay-retention-days-setting";

@Injectable()
export class InstanceSettingsService {
  constructor(
    private readonly repository: InstanceSettingsRepository,
    private readonly envService: EnvService,
    // Optional: tests that boot only the settings have no event emitter, and nobody to tell
    @Optional() private readonly eventEmitter?: EventEmitter2,
  ) {}

  async getSettings(): Promise<InstanceSettings> {
    const existing = await this.repository.findOne();

    if (existing) {
      return this.applyEnvOverrides(existing);
    }

    const defaults = InstanceSettings.create({
      signupEnabled: {
        value: true,
      },
    });
    const saved = await this.repository.save(defaults);
    return this.applyEnvOverrides(saved);
  }

  async updateSettings(updates: Partial<InstanceSettingsDbProps>): Promise<InstanceSettings> {
    const current = await this.getSettings();
    const updated = current.update(updates);
    const saved = this.applyEnvOverrides(await this.repository.save(updated));
    // Other modules react on their own, e.g. Challenge Mode ends its sessions once switched off
    this.eventEmitter?.emit(
      INSTANCE_SETTINGS_UPDATED_EVENT,
      InstanceSettingsUpdatedEvent.create({
        challengeModeEnabled: saved.challengeModeEnabled.value,
      }),
    );
    return saved;
  }

  private applyEnvOverrides(settings: InstanceSettings): InstanceSettings {
    const enforcedSignup = this.envService.get(SignupEnabledSetting.ENV_NAME);
    const envOrganizationCreationEnabled = this.envService.get(
      OrganizationCreationEnabledSetting.ENV_NAME,
    );
    const envOrganizationCreationRequiresVerifiedEmail = this.envService.get(
      OrganizationCreationRequiresVerifiedEmailSetting.ENV_NAME,
    );
    const envPermalinkBaseUrl = this.envService.get(PermalinkBaseUrlSetting.ENV_NAME);

    return settings.withEnvOverrides({
      signupEnabled: enforcedSignup,
      organizationCreationEnabled: envOrganizationCreationEnabled,
      organizationCreationRequiresVerifiedEmail: envOrganizationCreationRequiresVerifiedEmail,
      permalinkBaseUrl: envPermalinkBaseUrl,
      challengeModeEnabled: this.envService.get(ChallengeModeEnabledSetting.ENV_NAME),
      challengeRecordingController: this.envService.get(
        ChallengeRecordingControllerSetting.ENV_NAME,
      ),
      challengePrivacyNoticeUrl: this.envService.get(ChallengePrivacyNoticeUrlSetting.ENV_NAME),
      challengeReplayRetentionDays: this.envService.get(
        ChallengeReplayRetentionDaysSetting.ENV_NAME,
      ),
    });
  }
}
