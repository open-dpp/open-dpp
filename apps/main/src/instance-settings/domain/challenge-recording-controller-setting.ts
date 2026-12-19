import { StringInstanceSetting, StringInstanceSettingCreateProps } from "./string-instance-setting";

/** Whoever records Challenge Sessions, named in the consent. Not set by default. */
export class ChallengeRecordingControllerSetting extends StringInstanceSetting {
  static readonly ENV_NAME = "OPEN_DPP_INSTANCE_CHALLENGE_RECORDING_CONTROLLER";
  static readonly NAME = "challengeRecordingController";

  public static create(data: StringInstanceSettingCreateProps = {}): StringInstanceSetting {
    return new StringInstanceSetting(
      ChallengeRecordingControllerSetting.NAME,
      ChallengeRecordingControllerSetting.ENV_NAME,
      data.value ?? null,
      data.locked,
    );
  }
}
