import { InstanceSetting, InstanceSettingCreateProps } from "./instance-setting";

/** While on, only users with a verified email address may create organizations; admins always may. */
export class OrganizationCreationRequiresVerifiedEmailSetting {
  static readonly ENV_NAME = "OPEN_DPP_INSTANCE_ORGANIZATION_CREATION_REQUIRES_VERIFIED_EMAIL";

  public static create(data: InstanceSettingCreateProps<boolean>): InstanceSetting<boolean> {
    return InstanceSetting.create(
      "organizationCreationRequiresVerifiedEmail",
      OrganizationCreationRequiresVerifiedEmailSetting.ENV_NAME,
      data.value ?? false,
      data.locked,
    );
  }
}
