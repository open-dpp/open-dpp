import type {
  CustomDomainChecksDto,
  CustomDomainReleaseQuery,
  CustomDomainRequest,
  CustomDomainSettingsDto,
} from "@open-dpp/dto";
import type { MemberRoleType } from "../../identity/organizations/domain/member-role.enum";
import type { UserRoleType } from "../../identity/users/domain/user-role.enum";
import type { CustomDomain } from "../domain/custom-domain";
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Put,
  Query,
} from "@nestjs/common";
import {
  CustomDomainReleaseQuerySchema,
  CustomDomainRequestSchema,
  CustomDomainSettingsDtoSchema,
} from "@open-dpp/dto";
import { MemberRoleDecorator } from "../../identity/auth/presentation/decorators/member-role.decorator";
import { OrganizationId } from "../../identity/auth/presentation/decorators/organization-id.decorator";
import { UserRoleDecorator } from "../../identity/auth/presentation/decorators/user-role.decorator";
import { PermalinkRepository } from "../../permalink/infrastructure/permalink.repository";
import { CustomDomainService } from "../application/services/custom-domain.service";

/** The custom domain in the settings of an organization. */
@Controller("/custom-domain")
export class CustomDomainController {
  constructor(
    private readonly customDomainService: CustomDomainService,
    private readonly permalinkRepository: PermalinkRepository,
  ) {}

  @Get()
  async getSettings(@OrganizationId() organizationId: string): Promise<CustomDomainSettingsDto> {
    return await this.toSettingsDto(
      await this.customDomainService.findByOrganizationId(organizationId),
    );
  }

  @Put()
  async reserve(
    @OrganizationId() organizationId: string,
    @Body({ schema: CustomDomainRequestSchema }) body: CustomDomainRequest,
    @MemberRoleDecorator() memberRole: MemberRoleType | undefined,
    @UserRoleDecorator() userRole: UserRoleType,
  ): Promise<CustomDomainSettingsDto> {
    return await this.toSettingsDto(
      await this.customDomainService.reserve(organizationId, body, { memberRole, userRole }),
    );
  }

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  async release(
    @OrganizationId() organizationId: string,
    @Query({ schema: CustomDomainReleaseQuerySchema }) query: CustomDomainReleaseQuery,
    @MemberRoleDecorator() memberRole: MemberRoleType | undefined,
    @UserRoleDecorator() userRole: UserRoleType,
  ): Promise<void> {
    await this.customDomainService.release(organizationId, query.hostname, {
      memberRole,
      userRole,
    });
  }

  @Post("/check")
  @HttpCode(HttpStatus.OK)
  async check(@OrganizationId() organizationId: string): Promise<CustomDomainSettingsDto> {
    const { domain, checks } = await this.customDomainService.check(organizationId);
    return await this.toSettingsDto(domain, checks);
  }

  private async toSettingsDto(
    domain: CustomDomain | null,
    checks: CustomDomainChecksDto | null = null,
  ): Promise<CustomDomainSettingsDto> {
    return CustomDomainSettingsDtoSchema.parse({
      enabled: this.customDomainService.isEnabled(),
      targetHostname: this.customDomainService.getTargetHostname(),
      customDomain: domain && {
        hostname: domain.hostname,
        status: domain.status,
        publishedLinkCount: await this.permalinkRepository.countPublishedUnderHostname(
          domain.organizationId,
          domain.hostname,
        ),
      },
      checks,
    });
  }
}
