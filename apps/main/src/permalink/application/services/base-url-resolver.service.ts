import { Injectable, Logger } from "@nestjs/common";
import { canonicaliseBaseUrl, PermalinkFallbackBaseUrlSource } from "@open-dpp/dto";
import { EnvService } from "@open-dpp/env";
import { Branding } from "../../../branding/domain/branding";
import { BrandingRepository } from "../../../branding/infrastructure/branding.repository";
import { InstanceSettings } from "../../../instance-settings/domain/instance-settings";
import { InstanceSettingsService } from "../../../instance-settings/application/services/instance-settings.service";
import { CustomDomainService } from "../../../custom-domains/application/services/custom-domain.service";
import { describeError } from "../../../lib/describe-error";
import { computePermalinkBaseUrlFallback } from "../../../lib/permalink-fallback";

/** What an organization has configured as the base of its new links, in order of precedence. */
export interface OrganizationLinkBases {
  /** Its custom domain, only while that is active. */
  customDomainUrl: string | null;
  brandingUrl: string | null;
}

@Injectable()
export class BaseUrlResolver {
  private readonly logger = new Logger(BaseUrlResolver.name);

  constructor(
    private readonly brandingRepository: BrandingRepository,
    private readonly envService: EnvService,
    private readonly instanceSettingsService: InstanceSettingsService,
    private readonly customDomainService: CustomDomainService,
  ) {}

  async getInstanceBaseUrl(): Promise<string> {
    return resolveInstanceBaseUrl(
      await this.instanceSettingsService.getSettings(),
      this.envService,
    );
  }

  async loadBrandingOrNull(organizationId: string): Promise<Branding | null> {
    return this.brandingRepository.findOneByOrganizationIdOrNull(organizationId);
  }

  async loadLinkBases(organizationId: string): Promise<OrganizationLinkBases> {
    return await this.linkBasesOf(
      await this.brandingRepository.findOneByOrganizationId(organizationId),
    );
  }

  /** `null` if the bases could not be loaded. Nothing may be frozen with them then. */
  async loadLinkBasesOrNull(organizationId: string): Promise<OrganizationLinkBases | null> {
    const branding = await this.loadBrandingOrNull(organizationId);
    return branding ? await this.loadLinkBasesOfOrNull(branding) : null;
  }

  /** Like {@link loadLinkBasesOrNull}, for a caller that has the branding already. */
  async loadLinkBasesOfOrNull(branding: Branding): Promise<OrganizationLinkBases | null> {
    try {
      return await this.linkBasesOf(branding);
    } catch (error) {
      this.logger.warn(
        `Loading the custom domain failed for organizationId=${branding.organizationId}: ${describeError(error)}`,
      );
      return null;
    }
  }

  private async linkBasesOf(branding: Branding): Promise<OrganizationLinkBases> {
    return {
      customDomainUrl: await this.customDomainService.getActiveUrl(branding.organizationId),
      brandingUrl: branding.permalinkBaseUrl,
    };
  }

  async resolveFallbackBase(
    organizationId?: string,
  ): Promise<{ url: string; source: PermalinkFallbackBaseUrlSource }> {
    const bases = organizationId ? await this.loadLinkBasesOrNull(organizationId) : null;
    const envUrl = await this.getInstanceBaseUrl();
    return resolveFallbackBaseUrl(bases, envUrl);
  }

  async getResolverBase(organizationId?: string): Promise<string> {
    return (await this.resolveFallbackBase(organizationId)).url;
  }
}

export function resolveInstanceBaseUrl(
  settings: InstanceSettings,
  envService: Pick<EnvService, "get">,
): string {
  return (
    settings.permalinkBaseUrl.value ??
    computePermalinkBaseUrlFallback(envService.get("OPEN_DPP_URL"))
  );
}

export function resolveFallbackBaseUrl(
  bases: OrganizationLinkBases | null,
  fallbackEnvUrl: string,
): { url: string; source: PermalinkFallbackBaseUrlSource } {
  if (bases?.customDomainUrl) {
    return { url: bases.customDomainUrl, source: "custom-domain" };
  }
  if (bases?.brandingUrl) {
    return { url: bases.brandingUrl, source: "branding" };
  }
  return { url: canonicaliseBaseUrl(fallbackEnvUrl), source: "instance" };
}
