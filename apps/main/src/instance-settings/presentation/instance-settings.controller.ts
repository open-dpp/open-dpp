import { Body, Controller, Get, Patch } from "@nestjs/common";
import { EnvService } from "@open-dpp/env";
import { ZodValidationPipe } from "@open-dpp/exception";
import { AllowAnonymous } from "../../identity/auth/presentation/decorators/allow-anonymous.decorator";
import { UserHasRole } from "../../identity/auth/presentation/decorators/user-has-role.decorator";
import { UserRole, type UserRoleType } from "../../identity/users/domain/user-role.enum";
import { InstanceSettingsService } from "../application/services/instance-settings.service";
import { UserRoleDecorator } from "../../identity/auth/presentation/decorators/user-role.decorator";
import {
  type InstanceSettingsDto,
  InstanceSettingsDtoSchema,
  type InstanceSettingsUpdateDto,
  InstanceSettingsUpdateDtoSchema,
  type PublicInstanceSettingsDto,
  PublicInstanceSettingsDtoSchema,
} from "@open-dpp/dto";
import { computePermalinkBaseUrlFallback } from "../../lib/permalink-fallback";

@Controller("instance-settings")
export class InstanceSettingsController {
  constructor(
    private readonly instanceSettingsService: InstanceSettingsService,
    private readonly envService: EnvService,
  ) {}

  @Get()
  @UserHasRole([UserRole.ADMIN])
  async getSettings(): Promise<InstanceSettingsDto> {
    const settings = await this.instanceSettingsService.getSettings();
    return InstanceSettingsDtoSchema.parse({
      ...settings.toResponse(),
      effectiveFallback: this.computeEffectiveFallback(),
    });
  }

  @Patch()
  @UserHasRole([UserRole.ADMIN])
  async updateSettings(
    @Body(new ZodValidationPipe(InstanceSettingsUpdateDtoSchema)) body: InstanceSettingsUpdateDto,
  ): Promise<InstanceSettingsDto> {
    const settings = await this.instanceSettingsService.updateSettings(body);
    return InstanceSettingsDtoSchema.parse({
      ...settings.toResponse(),
      effectiveFallback: this.computeEffectiveFallback(),
    });
  }

  private computeEffectiveFallback(): string {
    return computePermalinkBaseUrlFallback(this.envService.get("OPEN_DPP_URL"));
  }

  @Get("public")
  @AllowAnonymous()
  async getPublicSettings(
    @UserRoleDecorator() userRole: UserRoleType,
  ): Promise<PublicInstanceSettingsDto> {
    const settings = await this.instanceSettingsService.getSettings();
    let settingsVisibleToRegisteredUsers = {};
    if (userRole !== UserRole.ANONYMOUS) {
      settingsVisibleToRegisteredUsers = {
        organizationCreationEnabled: settings.organizationCreationEnabled.value,
        organizationCreationRequiresVerifiedEmail:
          settings.organizationCreationRequiresVerifiedEmail.value,
        usageManagementUrl: this.envService.get("OPEN_DPP_USAGE_MANAGEMENT_URL"),
      };
    }
    return PublicInstanceSettingsDtoSchema.parse({
      signupEnabled: settings.signupEnabled.value,
      ...settingsVisibleToRegisteredUsers,
      legalLinks: {
        privacyPolicyUrl: this.envService.get("OPEN_DPP_LEGAL_PRIVACY_POLICY_URL"),
        termsOfServiceUrl: this.envService.get("OPEN_DPP_LEGAL_TERMS_OF_SERVICE_URL"),
        imprintUrl: this.envService.get("OPEN_DPP_LEGAL_IMPRINT_URL"),
      },
    });
  }
}
