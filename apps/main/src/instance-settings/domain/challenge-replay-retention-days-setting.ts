import { NumberInstanceSetting, NumberInstanceSettingCreateProps } from "./number-instance-setting";

/**
 * How many days a Replay and everything about its Participant are kept. Each Challenge Session
 * keeps the deletion date promised at its start; a shorter period applies to all of them at once.
 */
export class ChallengeReplayRetentionDaysSetting extends NumberInstanceSetting {
  static readonly ENV_NAME = "OPEN_DPP_INSTANCE_CHALLENGE_REPLAY_RETENTION_DAYS";
  static readonly NAME = "challengeReplayRetentionDays";
  static readonly DEFAULT_DAYS = 90;

  public static create(data: NumberInstanceSettingCreateProps = {}): NumberInstanceSetting {
    return new NumberInstanceSetting(
      ChallengeReplayRetentionDaysSetting.NAME,
      ChallengeReplayRetentionDaysSetting.ENV_NAME,
      data.value ?? ChallengeReplayRetentionDaysSetting.DEFAULT_DAYS,
      data.locked,
    );
  }
}
