import { randomUUID } from "node:crypto";
import { ForbiddenError } from "@open-dpp/exception";
import { UserRole, UserRoleType } from "../../identity/users/domain/user-role.enum";
import {
  BooleanInstanceSettingCreateProps,
  BooleanInstanceSettingResponse,
} from "./boolean-instance-setting";
import { SignupEnabledSetting } from "./signup-enabled-setting";
import { OrganizationCreationEnabledSetting } from "./organization-creation-enabled-setting";
import { OrganizationCreationRequiresVerifiedEmailSetting } from "./organization-creation-requires-verified-email-setting";
import { PermalinkBaseUrlSetting } from "./permalink-base-url-setting";
import { ChallengeModeEnabledSetting } from "./challenge-mode-enabled-setting";
import { ChallengeRecordingControllerSetting } from "./challenge-recording-controller-setting";
import { ChallengePrivacyNoticeUrlSetting } from "./challenge-privacy-notice-url-setting";
import { ChallengeReplayRetentionDaysSetting } from "./challenge-replay-retention-days-setting";
import {
  NumberInstanceSetting,
  NumberInstanceSettingCreateProps,
  NumberInstanceSettingResponse,
} from "./number-instance-setting";
import {
  StringInstanceSetting,
  StringInstanceSettingCreateProps,
  StringInstanceSettingResponse,
} from "./string-instance-setting";

type BooleanInstanceSettingCreatePropsWithoutName = Omit<
  BooleanInstanceSettingCreateProps,
  "name" | "envName"
>;
type StringInstanceSettingCreatePropsWithoutName = Omit<
  StringInstanceSettingCreateProps,
  "name" | "envName"
>;
type NumberInstanceSettingCreatePropsWithoutName = Omit<
  NumberInstanceSettingCreateProps,
  "name" | "envName"
>;
export interface InstanceSettingsCreateProps {
  signupEnabled?: BooleanInstanceSettingCreatePropsWithoutName;
  organizationCreationEnabled?: BooleanInstanceSettingCreatePropsWithoutName;
  organizationCreationRequiresVerifiedEmail?: BooleanInstanceSettingCreatePropsWithoutName;
  permalinkBaseUrl?: StringInstanceSettingCreatePropsWithoutName;
  challengeModeEnabled?: BooleanInstanceSettingCreatePropsWithoutName;
  challengeRecordingController?: StringInstanceSettingCreatePropsWithoutName;
  challengePrivacyNoticeUrl?: StringInstanceSettingCreatePropsWithoutName;
  challengeReplayRetentionDays?: NumberInstanceSettingCreatePropsWithoutName;
}

export interface InstanceSettingsDbProps {
  id: string;
  signupEnabled: boolean;
  organizationCreationEnabled: boolean;
  organizationCreationRequiresVerifiedEmail: boolean;
  permalinkBaseUrl: string | null;
  challengeModeEnabled: boolean;
  challengeRecordingController: string | null;
  challengePrivacyNoticeUrl: string | null;
  challengeReplayRetentionDays: number;
}

export interface InstanceSettingsResponseProps {
  id: string;
  signupEnabled: BooleanInstanceSettingResponse;
  organizationCreationEnabled: BooleanInstanceSettingResponse;
  organizationCreationRequiresVerifiedEmail: BooleanInstanceSettingResponse;
  permalinkBaseUrl: StringInstanceSettingResponse;
  challengeModeEnabled: BooleanInstanceSettingResponse;
  challengeRecordingController: StringInstanceSettingResponse;
  challengePrivacyNoticeUrl: StringInstanceSettingResponse;
  challengeReplayRetentionDays: NumberInstanceSettingResponse;
}

export interface EnvOverrideProps {
  signupEnabled?: boolean;
  organizationCreationEnabled?: boolean;
  organizationCreationRequiresVerifiedEmail?: boolean;
  permalinkBaseUrl?: string;
  challengeModeEnabled?: boolean;
  challengeRecordingController?: string;
  challengePrivacyNoticeUrl?: string;
  challengeReplayRetentionDays?: number;
}

export class InstanceSettings {
  private constructor(
    public readonly id: string,
    public readonly signupEnabled: SignupEnabledSetting,
    public readonly organizationCreationEnabled: OrganizationCreationEnabledSetting,
    public readonly organizationCreationRequiresVerifiedEmail: OrganizationCreationRequiresVerifiedEmailSetting,
    public readonly permalinkBaseUrl: StringInstanceSetting,
    public readonly challengeModeEnabled: ChallengeModeEnabledSetting,
    public readonly challengeRecordingController: StringInstanceSetting,
    public readonly challengePrivacyNoticeUrl: StringInstanceSetting,
    public readonly challengeReplayRetentionDays: NumberInstanceSetting,
  ) {}

  public static create(props: InstanceSettingsCreateProps = {}): InstanceSettings {
    return new InstanceSettings(
      randomUUID(),
      props.signupEnabled
        ? SignupEnabledSetting.create(props.signupEnabled)
        : SignupEnabledSetting.create({}),
      props.organizationCreationEnabled
        ? OrganizationCreationEnabledSetting.create(props.organizationCreationEnabled)
        : OrganizationCreationEnabledSetting.create({}),
      OrganizationCreationRequiresVerifiedEmailSetting.create(
        props.organizationCreationRequiresVerifiedEmail ?? {},
      ),
      props.permalinkBaseUrl
        ? PermalinkBaseUrlSetting.create(props.permalinkBaseUrl)
        : PermalinkBaseUrlSetting.create({}),
      ChallengeModeEnabledSetting.create(props.challengeModeEnabled ?? {}),
      ChallengeRecordingControllerSetting.create(props.challengeRecordingController),
      ChallengePrivacyNoticeUrlSetting.create(props.challengePrivacyNoticeUrl),
      ChallengeReplayRetentionDaysSetting.create(props.challengeReplayRetentionDays),
    );
  }

  public static loadFromDb(props: InstanceSettingsDbProps): InstanceSettings {
    return new InstanceSettings(
      props.id,
      SignupEnabledSetting.create({ value: props.signupEnabled }),
      OrganizationCreationEnabledSetting.create({ value: props.organizationCreationEnabled }),
      OrganizationCreationRequiresVerifiedEmailSetting.create({
        value: props.organizationCreationRequiresVerifiedEmail,
      }),
      PermalinkBaseUrlSetting.create({ value: props.permalinkBaseUrl }),
      ChallengeModeEnabledSetting.create({ value: props.challengeModeEnabled }),
      ChallengeRecordingControllerSetting.create({ value: props.challengeRecordingController }),
      ChallengePrivacyNoticeUrlSetting.create({ value: props.challengePrivacyNoticeUrl }),
      ChallengeReplayRetentionDaysSetting.create({ value: props.challengeReplayRetentionDays }),
    );
  }

  public withEnvOverrides(overrides: EnvOverrideProps): InstanceSettings {
    return new InstanceSettings(
      this.id,
      this.signupEnabled.withEnvOverrides(overrides.signupEnabled),
      this.organizationCreationEnabled.withEnvOverrides(overrides.organizationCreationEnabled),
      this.organizationCreationRequiresVerifiedEmail.withEnvOverrides(
        overrides.organizationCreationRequiresVerifiedEmail,
      ),
      this.permalinkBaseUrl.withEnvOverrides(overrides.permalinkBaseUrl),
      this.challengeModeEnabled.withEnvOverrides(overrides.challengeModeEnabled),
      this.challengeRecordingController.withEnvOverrides(overrides.challengeRecordingController),
      this.challengePrivacyNoticeUrl.withEnvOverrides(overrides.challengePrivacyNoticeUrl),
      this.challengeReplayRetentionDays.withEnvOverrides(overrides.challengeReplayRetentionDays),
    );
  }

  public update(props: Partial<InstanceSettingsDbProps>): InstanceSettings {
    return new InstanceSettings(
      this.id,
      this.signupEnabled.update(props.signupEnabled),
      this.organizationCreationEnabled.update(props.organizationCreationEnabled),
      this.organizationCreationRequiresVerifiedEmail.update(
        props.organizationCreationRequiresVerifiedEmail,
      ),
      this.permalinkBaseUrl.update(props.permalinkBaseUrl),
      this.challengeModeEnabled.update(props.challengeModeEnabled),
      this.challengeRecordingController.update(props.challengeRecordingController),
      this.challengePrivacyNoticeUrl.update(props.challengePrivacyNoticeUrl),
      this.challengeReplayRetentionDays.update(props.challengeReplayRetentionDays),
    );
  }

  /**
   * Admins may always create organizations. Everyone else needs organization creation to be
   * enabled and, while the instance requires it, a verified email address.
   */
  public assertMayCreateOrganization(userRole: UserRoleType, emailVerified: boolean): void {
    if (userRole === UserRole.ADMIN) {
      return;
    }
    if (!this.organizationCreationEnabled.value) {
      throw new ForbiddenError("Organization creation is not enabled for this instance.");
    }
    if (this.organizationCreationRequiresVerifiedEmail.value && !emailVerified) {
      throw new ForbiddenError(
        "You must verify your email address before you can create an organization.",
      );
    }
  }

  /**
   * What the database holds: the stored values. A value an environment variable sets is in
   * force (see toResponse), but never saved.
   */
  public toDatabase(): InstanceSettingsDbProps {
    return {
      id: this.id,
      signupEnabled: this.signupEnabled.storedValue,
      organizationCreationEnabled: this.organizationCreationEnabled.storedValue,
      organizationCreationRequiresVerifiedEmail:
        this.organizationCreationRequiresVerifiedEmail.storedValue,
      permalinkBaseUrl: this.permalinkBaseUrl.storedValue,
      challengeModeEnabled: this.challengeModeEnabled.storedValue,
      challengeRecordingController: this.challengeRecordingController.storedValue,
      challengePrivacyNoticeUrl: this.challengePrivacyNoticeUrl.storedValue,
      challengeReplayRetentionDays: this.challengeReplayRetentionDays.storedValue,
    };
  }

  public toResponse(): InstanceSettingsResponseProps {
    return {
      id: this.id,
      signupEnabled: this.signupEnabled.toResponse(),
      organizationCreationEnabled: this.organizationCreationEnabled.toResponse(),
      organizationCreationRequiresVerifiedEmail:
        this.organizationCreationRequiresVerifiedEmail.toResponse(),
      permalinkBaseUrl: this.permalinkBaseUrl.toResponse(),
      challengeModeEnabled: this.challengeModeEnabled.toResponse(),
      challengeRecordingController: this.challengeRecordingController.toResponse(),
      challengePrivacyNoticeUrl: this.challengePrivacyNoticeUrl.toResponse(),
      challengeReplayRetentionDays: this.challengeReplayRetentionDays.toResponse(),
    };
  }
}
