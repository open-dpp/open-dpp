import {
  BooleanInstanceSetting,
  BooleanInstanceSettingCreateProps,
} from "./boolean-instance-setting";

/** While on, only users with a verified email address may create organizations; admins always may. */
export class OrganizationCreationRequiresVerifiedEmailSetting extends BooleanInstanceSetting {
  static readonly ENV_NAME = "OPEN_DPP_INSTANCE_ORGANIZATION_CREATION_REQUIRES_VERIFIED_EMAIL";

  public static create(data: BooleanInstanceSettingCreateProps) {
    return new BooleanInstanceSetting(
      "organizationCreationRequiresVerifiedEmail",
      OrganizationCreationRequiresVerifiedEmailSetting.ENV_NAME,
      data.value ?? false,
      data.locked,
    );
  }
}
