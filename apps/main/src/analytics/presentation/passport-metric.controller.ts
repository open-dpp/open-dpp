import type { PassportPageViewDto } from "@open-dpp/dto";
import { Body, Controller, Get, Logger, Post, Query } from "@nestjs/common";
import { PassportPageViewSchema } from "@open-dpp/dto";
import type { CustomDomain } from "../../custom-domains/domain/custom-domain";
import { RequestCustomDomain } from "../../custom-domains/presentation/request-custom-domain";
import type { Session } from "../../identity/auth/domain/session";
import { AuthSession } from "../../identity/auth/presentation/decorators/auth-session.decorator";
import { OptionalAuth } from "../../identity/auth/presentation/decorators/optional-auth.decorator";
import { OrganizationId } from "../../identity/auth/presentation/decorators/organization-id.decorator";
import { PermalinkApplicationService } from "../../permalink/application/services/permalink.application.service";
import { PassportMetric } from "../domain/passport-metric";
import { PassportMetricService } from "../infrastructure/passport-metric.service";
import { PassportMetricQuerySchema } from "./dto/passport-metric-query.dto";

@Controller()
export class PassportMetricController {
  private readonly logger = new Logger(PassportMetricController.name);

  constructor(
    private passportMetricService: PassportMetricService,
    private permalinkApplicationService: PermalinkApplicationService,
  ) {}

  @OptionalAuth()
  @Post("/passport-metrics/page-views")
  async handlePassportPageViewed(
    @Body({ schema: PassportPageViewSchema })
    passportPageViewDto: PassportPageViewDto,
    @AuthSession() session: Session | undefined,
    @RequestCustomDomain() customDomain: CustomDomain | undefined,
  ) {
    const passportMetadata = await this.permalinkApplicationService.getMetadataByPermalink(
      passportPageViewDto.permalink,
      { userId: session?.userId },
    );
    customDomain?.assertServes(passportMetadata.organizationId);

    const passportMetric = PassportMetric.createPageView({
      source: {
        organizationId: passportMetadata.organizationId,
        passportId: passportMetadata.passportId,
        templateId: passportMetadata.templateId ?? null,
      },
      date: new Date(Date.now()),
      page: passportPageViewDto.page,
    });
    const { id } = await this.passportMetricService.create(passportMetric);

    return {
      id,
    };
  }

  @Get("/passport-metrics")
  async getPassportMetric(
    @OrganizationId() organizationId: string,
    @Query("startDate") startDate: string,
    @Query("endDate") endDate: string,
    @Query("templateId") templateId: string | undefined,
    @Query("passportId") passportId: string,
    @Query("type") type: string,
    @Query("valueKey") valueKey: string,
    @Query("period") period: string,
    @Query("timezone") timezone: string,
  ) {
    const query = PassportMetricQuerySchema.parse({
      startDate,
      endDate,
      templateId,
      passportId,
      type,
      valueKey,
      period,
      timezone,
    });
    this.logger.log(
      `Start processing passport metric query for organization ${organizationId} with query ${JSON.stringify(
        query,
      )}`,
    );
    return this.passportMetricService.computeStatistic(organizationId, query);
  }
}
