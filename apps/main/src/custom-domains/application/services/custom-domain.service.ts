import type { CustomDomainChecksDto, CustomDomainRequest } from "@open-dpp/dto";
import type { OrganizationSettingsActor } from "../../../identity/organizations/domain/organization-settings-access";
import { Injectable } from "@nestjs/common";
import { canonicaliseHostname } from "@open-dpp/dto";
import { EnvService } from "@open-dpp/env";
import { ConflictError, ForbiddenError, NotFoundError } from "@open-dpp/exception";
import { TransactionService } from "../../../database/transaction.service";
import { assertMayChangeOrganizationSettings } from "../../../identity/organizations/domain/organization-settings-access";
import { InstanceSettingsService } from "../../../instance-settings/application/services/instance-settings.service";
import { CustomDomain } from "../../domain/custom-domain";
import { CustomDomainProbe } from "../../infrastructure/custom-domain-probe";
import { CustomDomainRepository } from "../../infrastructure/custom-domain.repository";

export interface CheckedCustomDomain {
  domain: CustomDomain;
  checks: CustomDomainChecksDto;
}

/** In the form the hostname of a custom domain has, so that the two can be compared. */
function hostnameOfUrl(url: string): string {
  return canonicaliseHostname(new URL(url).hostname);
}

/**
 * Links under a domain stop working when an organization gives it up. So whoever does that names
 * the domain they mean, and never gives up one that somebody else has entered in the meantime.
 *
 * @throws ConflictError if the organization's domain is not the one the caller knows of
 */
function assertIsKnownDomain(current: CustomDomain | null, knownHostname: string | null): void {
  if ((current?.hostname ?? null) !== knownHostname) {
    throw new ConflictError("The custom domain was changed in the meantime");
  }
}

@Injectable()
export class CustomDomainService {
  constructor(
    private readonly customDomainRepository: CustomDomainRepository,
    private readonly customDomainProbe: CustomDomainProbe,
    private readonly instanceSettingsService: InstanceSettingsService,
    private readonly transactionService: TransactionService,
    private readonly envService: EnvService,
  ) {}

  isEnabled(): boolean {
    return this.envService.get("OPEN_DPP_CUSTOM_DOMAINS_ENABLED");
  }

  /** The hostname a custom domain's CNAME has to point to. It is the same for everyone. */
  getTargetHostname(): string {
    return hostnameOfUrl(this.envService.get("OPEN_DPP_URL"));
  }

  /** The hostnames the instance itself is reached on, which nobody can have as custom domain. */
  async getInstanceHostnames(): Promise<string[]> {
    const { permalinkBaseUrl } = await this.instanceSettingsService.getSettings();
    return [
      this.getTargetHostname(),
      ...(permalinkBaseUrl.value ? [hostnameOfUrl(permalinkBaseUrl.value)] : []),
    ];
  }

  /** An admin can make a hostname the instance's own after an organization has entered it. */
  private async isInstanceHostname(hostname: string): Promise<boolean> {
    return (await this.getInstanceHostnames()).includes(hostname);
  }

  async findByOrganizationId(organizationId: string): Promise<CustomDomain | null> {
    return await this.customDomainRepository.findOneByOrganizationId(organizationId);
  }

  /** The domain with this hostname, also if it was released. */
  async findByHostname(hostname: string): Promise<CustomDomain | null> {
    return await this.customDomainRepository.findOneByHostname(canonicaliseHostname(hostname));
  }

  /**
   * The custom domain a request to `hostname` came in on, also one that is released or not active
   * yet. Null for the instance's own hostnames, and for any other name or address the instance is
   * reached on, such as the name of its container.
   */
  async findByRequestHostname(hostname: string | undefined): Promise<CustomDomain | null> {
    if (!hostname || canonicaliseHostname(hostname) === this.getTargetHostname()) {
      return null;
    }
    const domain = await this.findByHostname(hostname);
    return domain && !(await this.isInstanceHostname(domain.hostname)) ? domain : null;
  }

  /** The base of the organization's new links, or null if it has no active custom domain. */
  async getActiveUrl(organizationId: string): Promise<string | null> {
    if (!this.isEnabled()) {
      return null;
    }
    const domain = await this.findByOrganizationId(organizationId);
    return domain?.isActive() && !(await this.isInstanceHostname(domain.hostname))
      ? domain.url
      : null;
  }

  /**
   * Reserves `hostname` for the organization and releases the domain it had before, which has to be
   * `replaces`. Entering the same hostname again changes nothing.
   *
   * @throws ForbiddenError if the actor may not change the organization's settings, or the
   * instance offers no custom domains
   * @throws ValueError if the hostname cannot be a custom domain
   * @throws ConflictError if another organization has the hostname, or the domain the organization
   * had before is not `replaces`
   */
  async reserve(
    organizationId: string,
    { hostname, replaces }: CustomDomainRequest,
    actor: OrganizationSettingsActor,
  ): Promise<CustomDomain> {
    assertMayChangeOrganizationSettings(actor);
    this.assertEnabled();
    const next = CustomDomain.create({
      organizationId,
      hostname,
      instanceHostnames: await this.getInstanceHostnames(),
    });
    return await this.transactionService.withTransaction(async (options) => {
      const current = await this.customDomainRepository.findOneByOrganizationId(
        organizationId,
        options,
      );
      if (current?.hostname === next.hostname) {
        return current;
      }
      assertIsKnownDomain(current, replaces);
      if (current) {
        await this.customDomainRepository.save(current.release(), options);
      }
      const holder = await this.customDomainRepository.findOneByHostname(next.hostname, options);
      if (holder?.isReleased()) {
        await this.customDomainRepository.deleteById(holder.id, options);
      }
      return await this.customDomainRepository.save(next, options);
    });
  }

  /**
   * @throws ForbiddenError if the actor may not change the organization's settings
   * @throws NotFoundError if the organization has no custom domain
   * @throws ConflictError if its custom domain is not `hostname`
   */
  async release(
    organizationId: string,
    hostname: string,
    actor: OrganizationSettingsActor,
  ): Promise<void> {
    assertMayChangeOrganizationSettings(actor);
    const domain = await this.findByOrganizationIdOrFail(organizationId);
    assertIsKnownDomain(domain, hostname);
    await this.update(domain.id, (current) => current.release());
  }

  /**
   * Takes a hostname from whichever organization has it, so that another one can enter it.
   *
   * @throws NotFoundError if no organization has it
   */
  async releaseByHostname(hostname: string): Promise<void> {
    const domain = await this.findByHostname(hostname);
    if (!domain || domain.isReleased()) {
      throw new NotFoundError(`No organization uses ${hostname}`);
    }
    await this.update(domain.id, (current) => current.release());
  }

  /**
   * Checks the DNS entry, then HTTPS, and activates the domain once both work. The result of the
   * DNS check is stored before HTTPS is tried, because that request can make the reverse proxy ask
   * whether it may get a certificate for the domain.
   *
   * @throws ForbiddenError if the instance offers no custom domains
   * @throws NotFoundError if the organization has no custom domain
   */
  async check(organizationId: string): Promise<CheckedCustomDomain> {
    this.assertEnabled();
    const domain = await this.findByOrganizationIdOrFail(organizationId);
    const target = this.getTargetHostname();

    const dns = await this.customDomainProbe.checkDns(domain.hostname, target);
    const afterDns = await this.update(domain.id, (current) => current.withDnsCheck(dns.passed));
    if (!dns.passed) {
      return {
        domain: afterDns,
        checks: { dnsPassed: false, dnsRecords: dns.records, httpsPassed: false },
      };
    }

    const httpsPassed = await this.customDomainProbe.checkHttps(domain.hostname, target, domain.id);
    const afterHttps = httpsPassed
      ? await this.update(domain.id, (current) => current.withHttpsVerified())
      : afterDns;
    return {
      domain: afterHttps,
      checks: { dnsPassed: true, dnsRecords: dns.records, httpsPassed },
    };
  }

  /** Whether the reverse proxy may get a certificate for `hostname`. */
  async mayHaveCertificate(hostname: string): Promise<boolean> {
    return (
      this.isEnabled() && ((await this.findByHostname(hostname))?.mayHaveCertificate() ?? false)
    );
  }

  /** Every domain the reverse proxy has to serve with a certificate of its own. */
  async listWithCertificate(): Promise<CustomDomain[]> {
    if (!this.isEnabled()) {
      return [];
    }
    const domains = await this.customDomainRepository.findAll();
    return domains.filter((domain) => domain.mayHaveCertificate());
  }

  private assertEnabled(): void {
    if (!this.isEnabled()) {
      throw new ForbiddenError("This instance does not offer custom domains");
    }
  }

  private async findByOrganizationIdOrFail(organizationId: string): Promise<CustomDomain> {
    const domain = await this.findByOrganizationId(organizationId);
    if (!domain) {
      throw new NotFoundError("The organization has no custom domain");
    }
    return domain;
  }

  /**
   * Reads and saves in one transaction. The checks take seconds, and what they found must not undo
   * what happened to the domain in the meantime, such as its removal.
   */
  private async update(
    id: string,
    change: (current: CustomDomain) => CustomDomain,
  ): Promise<CustomDomain> {
    return await this.transactionService.withTransaction(async (options) => {
      const current = await this.customDomainRepository.findOneOrFail(id, options);
      const next = change(current);
      return next === current ? current : await this.customDomainRepository.save(next, options);
    });
  }
}
