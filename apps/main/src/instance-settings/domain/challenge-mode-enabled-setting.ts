import {
  BooleanInstanceSetting,
  BooleanInstanceSettingCreateProps,
} from "./boolean-instance-setting";

/**
 * Challenge Mode as a whole (GLOSSARY.md). Off by default: while off no Challenge link works,
 * nothing is recorded and the Simulated Clock is ignored everywhere.
 */
export class ChallengeModeEnabledSetting extends BooleanInstanceSetting {
  static readonly ENV_NAME = "OPEN_DPP_INSTANCE_CHALLENGE_MODE_ENABLED";

  public static create(data: BooleanInstanceSettingCreateProps) {
    return new BooleanInstanceSetting(
      "challengeModeEnabled",
      ChallengeModeEnabledSetting.ENV_NAME,
      data.value ?? false,
      data.locked,
    );
  }
}
