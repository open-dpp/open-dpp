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
export interface InstanceSettingsCreateProps {
  signupEnabled?: BooleanInstanceSettingCreatePropsWithoutName;
  organizationCreationEnabled?: BooleanInstanceSettingCreatePropsWithoutName;
  organizationCreationRequiresVerifiedEmail?: BooleanInstanceSettingCreatePropsWithoutName;
  permalinkBaseUrl?: StringInstanceSettingCreatePropsWithoutName;
}

export interface InstanceSettingsDbProps {
  id: string;
  signupEnabled: boolean;
  organizationCreationEnabled: boolean;
  organizationCreationRequiresVerifiedEmail: boolean;
  permalinkBaseUrl: string | null;
}

export interface InstanceSettingsResponseProps {
  id: string;
  signupEnabled: BooleanInstanceSettingResponse;
  organizationCreationEnabled: BooleanInstanceSettingResponse;
  organizationCreationRequiresVerifiedEmail: BooleanInstanceSettingResponse;
  permalinkBaseUrl: StringInstanceSettingResponse;
}

export interface EnvOverrideProps {
  signupEnabled?: boolean;
  organizationCreationEnabled?: boolean;
  organizationCreationRequiresVerifiedEmail?: boolean;
  permalinkBaseUrl?: string;
}

export class InstanceSettings {
  private constructor(
    public readonly id: string,
    public readonly signupEnabled: SignupEnabledSetting,
    public readonly organizationCreationEnabled: OrganizationCreationEnabledSetting,
    public readonly organizationCreationRequiresVerifiedEmail: OrganizationCreationRequiresVerifiedEmailSetting,
    public readonly permalinkBaseUrl: StringInstanceSetting,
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
    };
  }
}
