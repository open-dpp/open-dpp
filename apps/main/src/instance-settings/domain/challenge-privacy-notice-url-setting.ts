import { StringInstanceSetting, StringInstanceSettingCreateProps } from "./string-instance-setting";

/** The operator's own privacy notice for Challenge Sessions. Not set by default. */
export class ChallengePrivacyNoticeUrlSetting extends StringInstanceSetting {
  static readonly ENV_NAME = "OPEN_DPP_INSTANCE_CHALLENGE_PRIVACY_NOTICE_URL";
  static readonly NAME = "challengePrivacyNoticeUrl";

  public static create(data: StringInstanceSettingCreateProps = {}): StringInstanceSetting {
    return new StringInstanceSetting(
      ChallengePrivacyNoticeUrlSetting.NAME,
      ChallengePrivacyNoticeUrlSetting.ENV_NAME,
      data.value ?? null,
      data.locked,
    );
  }
}
