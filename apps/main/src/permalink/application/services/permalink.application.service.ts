import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import {
  baseUrlOrigin,
  buildGs1DigitalLink,
  Gs1DataAttributes,
  PermalinkFallbackBaseUrlSource,
  PermalinkKind,
  type PermalinkKindType,
  PermalinkMetadataDtoSchema,
  DigitalProductDocumentTypes,
} from "@open-dpp/dto";
import { ValueError } from "@open-dpp/exception";
import { z } from "zod/v4";
import { Branding } from "../../../branding/domain/branding";
import { BrandingRepository } from "../../../branding/infrastructure/branding.repository";
import { DbSessionOptions } from "../../../database/query-options";
import { TransactionService } from "../../../database/transaction.service";
import { MembersService } from "../../../identity/organizations/application/services/members.service";
import { isDuplicateKeyErrorOnField } from "../../../lib/mongo-errors";
import { Pagination } from "../../../pagination/pagination";
import { Passport } from "../../../passports/domain/passport";
import { PassportRepository } from "../../../passports/infrastructure/passport.repository";
import { PresentationConfiguration } from "../../../presentation-configurations/domain/presentation-configuration";
import { PresentationConfigurationService } from "../../../presentation-configurations/application/services/presentation-configuration.service";
import { PresentationConfigurationRepository } from "../../../presentation-configurations/infrastructure/presentation-configuration.repository";
import { PassportPermalinks } from "../../domain/passport-permalinks";
import { Permalink } from "../../domain/permalink";
import { PermalinkRepository } from "../../infrastructure/permalink.repository";
import type { Gs1Identity } from "../../../unique-product-identifier/domain/unique.product.identifier";
import { UniqueProductIdentifierRepository } from "../../../unique-product-identifier/infrastructure/unique-product-identifier.repository";
import { BaseUrlResolver, resolveFallbackBaseUrl } from "./base-url-resolver.service";

export interface PermalinkAccessContext {
  userId?: string;
}

export interface PermalinkUpdate {
  slug?: string | null;
  baseUrl?: string | null;
  gs1DataAttributes?: Gs1DataAttributes | null;
  presentationConfigurationId?: string | null;
}

export interface PermalinkListItem {
  permalink: Permalink;
  publicUrl: string;
  fallbackBaseUrl: string;
  fallbackBaseUrlSource: PermalinkFallbackBaseUrlSource;
}

export interface CreateGs1LinkPermalinkInput {
  passportId: string;
  uniqueProductIdentifierId: string;
  organizationId: string;
  presentationConfigurationId?: string | null;
  gs1DataAttributes?: Gs1DataAttributes | null;
  slug?: string | null;
  baseUrl?: string | null;
  makeOfficial?: boolean;
}

export interface CreateOpenDppPermalinkInput {
  passportId: string;
  organizationId: string;
  presentationConfigurationId?: string | null;
  uniqueProductIdentifierId?: string | null;
  slug?: string | null;
  baseUrl?: string | null;
  makeOfficial?: boolean;
}

@Injectable()
export class PermalinkApplicationService {
  constructor(
    private readonly permalinkRepository: PermalinkRepository,
    private readonly presentationConfigurationRepository: PresentationConfigurationRepository,
    private readonly presentationConfigurationService: PresentationConfigurationService,
    private readonly passportRepository: PassportRepository,
    private readonly brandingRepository: BrandingRepository,
    private readonly baseUrlResolver: BaseUrlResolver,
    private readonly uniqueProductIdentifierRepository: UniqueProductIdentifierRepository,
    private readonly membersService: MembersService,
    private readonly transactionService: TransactionService,
  ) {}

  private async inTransaction<T>(
    options: DbSessionOptions | undefined,
    work: (options: DbSessionOptions) => Promise<T>,
  ): Promise<T> {
    return options ? await work(options) : await this.transactionService.withTransaction(work);
  }

  /** A rule of {@link PassportPermalinks} that refuses a change is a conflict with its state. */
  private asConflict<T>(change: () => T): T {
    try {
      return change();
    } catch (error) {
      if (error instanceof ValueError) {
        throw new ConflictException(error.message);
      }
      throw error;
    }
  }

  /**
   * Saves `permalink` and, if the official flag moves, the permalink that gives it up. See
   * {@link PassportPermalinks.add} for who gets the flag.
   *
   * @param passport `undefined` if it is not visible yet, such as when it is created in the same
   * transaction. It then counts as no draft, which only matters when `officialOptions` are given.
   * @param officialOptions `undefined` for a system-created permalink
   * @throws ConflictException if `makeOfficial` is `true` but the passport is no draft and already
   * has an official permalink
   */
  private async saveNewPermalink(
    permalink: Permalink,
    passport: Passport | undefined,
    officialOptions: { makeOfficial?: boolean } | undefined,
    tx: DbSessionOptions,
  ): Promise<Permalink> {
    const siblings = PassportPermalinks.create(
      permalink.passportId,
      passport?.isDraft() ?? false,
      await this.permalinkRepository.findAllByPassportId(permalink.passportId, tx),
    );
    const changes = this.asConflict(() => siblings.add(permalink, officialOptions));
    let saved!: Permalink;
    for (const change of changes) {
      saved = await this.permalinkRepository.save(change, tx);
    }
    return saved;
  }

  async isMemberOfPassportOrg(
    passport: Passport,
    access: PermalinkAccessContext | undefined,
  ): Promise<boolean> {
    if (!access?.userId) {
      return false;
    }
    return await this.membersService.isMemberOfOrganization(access.userId, passport.organizationId);
  }

  async resolvePermalink(idOrSlug: string): Promise<Permalink> {
    if (z.uuid().safeParse(idOrSlug).success) {
      return await this.permalinkRepository.findOneOrFail(idOrSlug);
    }
    return await this.permalinkRepository.findBySlugOrFail(idOrSlug);
  }

  async resolveToPassport(
    idOrSlug: string,
    access?: PermalinkAccessContext,
  ): Promise<{
    permalink: Permalink;
    presentationConfiguration: PresentationConfiguration | null;
    passport: Passport;
  }> {
    const permalink = await this.resolvePermalink(idOrSlug);
    const passport = await this.passportRepository.findOneOrFail(permalink.passportId);
    if (!passport.isPublished() && !(await this.isMemberOfPassportOrg(passport, access))) {
      throw new NotFoundException(`Permalink ${permalink.id} not found`);
    }
    const presentationConfiguration =
      permalink.presentationConfigurationId === null
        ? null
        : await this.presentationConfigurationRepository.findOneOrFail(
            permalink.presentationConfigurationId,
          );
    if (
      presentationConfiguration !== null &&
      (presentationConfiguration.referenceType !== DigitalProductDocumentTypes.Passport ||
        presentationConfiguration.referenceId !== passport.id)
    ) {
      throw new NotFoundException(`Permalink ${permalink.id} does not target a passport`);
    }
    return { permalink, presentationConfiguration, passport };
  }

  async getMetadataByPermalink(idOrSlug: string, access?: PermalinkAccessContext) {
    const { passport } = await this.resolveToPassport(idOrSlug, access);
    return PermalinkMetadataDtoSchema.parse({
      organizationId: passport.organizationId,
      passportId: passport.id,
      templateId: passport.templateId,
    });
  }

  async createPermalinksForConfigs(
    configs: PresentationConfiguration[],
    organizationId: string,
    options?: DbSessionOptions,
  ): Promise<Permalink[]> {
    const results: Permalink[] = [];
    for (const config of configs) {
      if (config.referenceType !== DigitalProductDocumentTypes.Passport) {
        continue;
      }
      const existing = await this.permalinkRepository.findOpenDppByPresentationConfigurationId(
        config.id,
        options,
      );
      if (existing) {
        results.push(existing);
        continue;
      }
      const created = Permalink.create({
        passportId: config.referenceId,
        presentationConfigurationId: config.id,
        organizationId,
      });
      const passport = await this.passportRepository.findOne(config.referenceId);
      const saved = await this.inTransaction(options, (tx) =>
        this.saveNewPermalink(created, passport, undefined, tx),
      );
      results.push(await this.freezeNewPermalinkIfPublished(passport, saved, options));
    }
    return results;
  }

  private async freezeNewPermalinkIfPublished(
    passport: Passport | undefined,
    permalink: Permalink,
    options?: DbSessionOptions,
  ): Promise<Permalink> {
    if (!passport || !passport.isPublished()) {
      return permalink;
    }
    const branding = await this.loadBranding(passport.organizationId);
    return this.freezePermalink(permalink, branding, await this.getPermalinkBaseUrl(), options);
  }

  async getPermalinkBaseUrl(): Promise<string> {
    return this.baseUrlResolver.getInstanceBaseUrl();
  }

  async freezePermalink(
    permalink: Permalink,
    branding: Branding | null,
    fallbackEnvUrl: string,
    options?: DbSessionOptions,
  ): Promise<Permalink> {
    if (permalink.publishedUrl !== null) {
      return permalink;
    }
    const publicUrl = await this.computeFreezeUrl(permalink, branding, fallbackEnvUrl);
    const frozen = permalink.withPublishedUrl(publicUrl);
    // a racing freeze may have won since `permalink` was loaded; this returns the persisted winner
    return await this.permalinkRepository.save(frozen, options);
  }

  private async computeFreezeUrl(
    permalink: Permalink,
    branding: Branding | null,
    fallbackEnvUrl: string,
  ): Promise<string> {
    if (permalink.kind !== PermalinkKind.GS1_LINK) {
      return resolvePublicUrl(permalink, branding, fallbackEnvUrl);
    }
    const upi = await this.uniqueProductIdentifierRepository.findOneOrFail(
      permalink.uniqueProductIdentifierId as string,
    );
    if (!upi.gs1) {
      throw new ValueError(
        `Cannot freeze gs1-link permalink ${permalink.id}: UPI ${upi.uuid} has no GS1 identity`,
      );
    }
    return resolveGs1LinkPublicUrl(permalink, upi.gs1, branding, fallbackEnvUrl);
  }

  /**
   * The permalink's public URL, freezing the permalink first when {@link isDueForFreeze} says so.
   * Publishing freezes a passport's permalinks; this catches up the ones it missed, such as a
   * gs1-link created after the passport was published.
   *
   * @param branding `null` when it could not be loaded; the permalink then stays unfrozen.
   */
  async resolvePublicUrlAndFreezeIfPublished(
    permalink: Permalink,
    passport: Passport,
    branding: Branding | null,
    fallbackEnvUrl: string,
    options?: DbSessionOptions,
  ): Promise<{ permalink: Permalink; publicUrl: string }> {
    if (permalink.publishedUrl !== null) {
      return { permalink, publicUrl: permalink.publishedUrl };
    }
    if (!isDueForFreeze(permalink, passport, branding)) {
      const gs1Identities = await this.loadGs1IdentitiesForPermalinks([permalink]);
      return {
        permalink,
        publicUrl: this.resolveReadUrl(permalink, gs1Identities, branding, fallbackEnvUrl),
      };
    }
    const frozen = await this.freezePermalink(permalink, branding, fallbackEnvUrl, options);
    return { permalink: frozen, publicUrl: frozen.publishedUrl as string };
  }

  /**
   * Freezes every permalink of the passport. A passport without any gets its default permalink
   * first, so a published passport always has an official one.
   */
  async freezeAllForPassport(passport: Passport, options?: DbSessionOptions): Promise<void> {
    await this.inTransaction(options, async (tx) => {
      const existing = await this.permalinkRepository.findAllByPassportId(passport.id, tx);
      const permalinks =
        existing.length > 0 ? existing : [await this.ensureDefaultForPassport(passport, tx)];
      const branding = await this.loadBranding(passport.organizationId);
      const fallbackEnvUrl = await this.getPermalinkBaseUrl();
      for (const permalink of permalinks) {
        await this.freezePermalink(permalink, branding, fallbackEnvUrl, tx);
      }
    });
  }

  async loadBranding(organizationId: string): Promise<Branding> {
    return await this.brandingRepository.findOneByOrganizationId(organizationId);
  }

  private async loadGs1IdentitiesForPermalinks(
    permalinks: Permalink[],
  ): Promise<Map<string, Gs1Identity>> {
    const upiIds = [
      ...new Set(
        permalinks
          .filter(
            (p) =>
              p.kind === PermalinkKind.GS1_LINK &&
              p.publishedUrl === null &&
              p.uniqueProductIdentifierId !== null,
          )
          .map((p) => p.uniqueProductIdentifierId as string),
      ),
    ];
    const upis = await this.uniqueProductIdentifierRepository.findByIds(upiIds);
    const identities = new Map<string, Gs1Identity>();
    for (const upi of upis) {
      if (upi.gs1) {
        identities.set(upi.uuid, upi.gs1);
      }
    }
    return identities;
  }

  private async resolvePageContext(
    permalinks: Permalink[],
    organizationId: string | null,
  ): Promise<{
    branding: Branding | null;
    envUrl: string;
    gs1Identities: Map<string, Gs1Identity>;
  }> {
    const branding = organizationId
      ? await this.baseUrlResolver.loadBrandingOrNull(organizationId)
      : null;
    const envUrl = await this.getPermalinkBaseUrl();
    const gs1Identities = await this.loadGs1IdentitiesForPermalinks(permalinks);
    return { branding, envUrl, gs1Identities };
  }

  private async renderListItems(
    permalinks: Permalink[],
    organizationId: string | null,
  ): Promise<PermalinkListItem[]> {
    const { branding, envUrl, gs1Identities } = await this.resolvePageContext(
      permalinks,
      organizationId,
    );
    const fallback = resolveFallbackBaseUrl(branding, envUrl);
    return permalinks.map((permalink) => ({
      permalink,
      publicUrl: this.resolveReadUrl(permalink, gs1Identities, branding, envUrl),
      fallbackBaseUrl: fallback.url,
      fallbackBaseUrlSource: fallback.source,
    }));
  }

  private resolveReadUrl(
    permalink: Permalink,
    gs1Identities: Map<string, Gs1Identity>,
    branding: Branding | null,
    envUrl: string,
  ): string {
    if (permalink.publishedUrl !== null) {
      return permalink.publishedUrl;
    }
    if (permalink.kind === PermalinkKind.GS1_LINK && permalink.uniqueProductIdentifierId !== null) {
      const gs1 = gs1Identities.get(permalink.uniqueProductIdentifierId);
      if (gs1) {
        return resolveGs1LinkPublicUrl(permalink, gs1, branding, envUrl);
      }
    }
    return resolvePublicUrl(permalink, branding, envUrl);
  }

  async updatePermalink(
    permalinkId: string,
    update: PermalinkUpdate,
    options?: DbSessionOptions,
  ): Promise<Permalink> {
    let next = await this.permalinkRepository.findOneOrFail(permalinkId);
    if (update.slug !== undefined) {
      next = next.withSlug(update.slug);
    }
    if (update.baseUrl !== undefined) {
      next = next.withBaseUrl(update.baseUrl);
    }
    if (update.gs1DataAttributes !== undefined) {
      next = next.withGs1DataAttributes(update.gs1DataAttributes);
    }
    if (update.presentationConfigurationId !== undefined) {
      next = next.withPresentationConfigurationId(update.presentationConfigurationId);
    }
    return await this.permalinkRepository.save(next, options);
  }

  /**
   * Makes the permalink the official one of `passport`, which is only possible while the passport
   * is a draft. Does nothing if it already is.
   *
   * If a publish commits after `passport` was loaded, the move is still refused: publishing
   * freezes the official permalink, and a frozen permalink cannot give up the flag.
   *
   * @throws NotFoundError if the passport has no such permalink
   * @throws ConflictException if the passport is no draft
   */
  async makeOfficial(
    passport: Passport,
    permalinkId: string,
    options?: DbSessionOptions,
  ): Promise<Permalink> {
    return await this.inTransaction(options, async (tx) => {
      const all = await this.permalinkRepository.findAllByPassportId(passport.id, tx);
      const permalinks = PassportPermalinks.create(passport.id, passport.isDraft(), all);
      const changes = this.asConflict(() => permalinks.makeOfficial(permalinkId));
      const saved: Permalink[] = [];
      for (const change of changes) {
        saved.push(await this.permalinkRepository.save(change, tx));
      }
      return (
        saved.find((permalink) => permalink.id === permalinkId) ??
        all.find((permalink) => permalink.id === permalinkId)!
      );
    });
  }

  async ensureDefaultForPassport(
    passport: Passport,
    options?: DbSessionOptions,
  ): Promise<Permalink> {
    const config = await this.presentationConfigurationService.ensureDefaultForPassport(
      passport,
      options,
    );
    const [permalink] = await this.createPermalinksForConfigs(
      [config],
      passport.organizationId,
      options,
    );
    return permalink;
  }

  async createOpenDppPermalink(
    input: CreateOpenDppPermalinkInput,
    options?: DbSessionOptions,
  ): Promise<Permalink> {
    const permalink = Permalink.create({
      kind: PermalinkKind.OPEN_DPP,
      passportId: input.passportId,
      presentationConfigurationId: input.presentationConfigurationId ?? null,
      uniqueProductIdentifierId: input.uniqueProductIdentifierId ?? null,
      slug: input.slug ?? null,
      baseUrl: input.baseUrl ?? null,
      organizationId: input.organizationId,
    });
    try {
      return await this.inTransaction(options, async (tx) => {
        const passport = await this.passportRepository.findOne(input.passportId);
        const saved = await this.saveNewPermalink(
          permalink,
          passport,
          { makeOfficial: input.makeOfficial },
          tx,
        );
        if (!passport || !passport.isPublished()) {
          return saved;
        }
        const branding = await this.loadBranding(passport.organizationId);
        return await this.freezePermalink(saved, branding, await this.getPermalinkBaseUrl(), tx);
      });
    } catch (error) {
      if (isDuplicateKeyErrorOnField(error, "slug")) {
        throw new ConflictException("Slug is already taken");
      }
      throw error;
    }
  }

  async createGs1LinkPermalink(
    input: CreateGs1LinkPermalinkInput,
    options?: DbSessionOptions,
  ): Promise<Permalink> {
    try {
      return await this.inTransaction(options, async (tx) => {
        const existing = await this.permalinkRepository.findGs1LinkByUpiId(
          input.uniqueProductIdentifierId,
          tx,
        );
        if (existing) {
          throw new ConflictException(
            `A GS1-link permalink already exists for UPI ${input.uniqueProductIdentifierId}`,
          );
        }
        const permalink = Permalink.create({
          kind: PermalinkKind.GS1_LINK,
          passportId: input.passportId,
          uniqueProductIdentifierId: input.uniqueProductIdentifierId,
          presentationConfigurationId: input.presentationConfigurationId ?? null,
          gs1DataAttributes: input.gs1DataAttributes ?? null,
          slug: input.slug ?? null,
          baseUrl: input.baseUrl ?? null,
          organizationId: input.organizationId,
        });
        const passport = await this.passportRepository.findOne(input.passportId);
        return await this.saveNewPermalink(
          permalink,
          passport,
          { makeOfficial: input.makeOfficial },
          tx,
        );
      });
    } catch (error) {
      if (isDuplicateKeyErrorOnField(error, "uniqueProductIdentifierId")) {
        throw new ConflictException(
          `A GS1-link permalink already exists for UPI ${input.uniqueProductIdentifierId}`,
        );
      }
      if (isDuplicateKeyErrorOnField(error, "slug")) {
        throw new ConflictException("Slug is already taken");
      }
      throw error;
    }
  }

  /** @throws ConflictException see {@link deletePermalink} */
  async deleteGs1LinkForUpi(upiUuid: string, options?: DbSessionOptions): Promise<void> {
    await this.inTransaction(options, async (tx) => {
      const permalink = await this.permalinkRepository.findGs1LinkByUpiId(upiUuid, tx);
      if (permalink) {
        await this.removePermalink(permalink, tx);
      }
    });
  }

  /** @throws ConflictException if the permalink is published or the last one of its passport */
  async deletePermalink(permalinkId: string, options?: DbSessionOptions): Promise<void> {
    const permalink = await this.permalinkRepository.findOneOrFail(permalinkId);
    await this.inTransaction(options, (tx) => this.removePermalink(permalink, tx));
  }

  /**
   * The one way to delete a single permalink, so that {@link PassportPermalinks.remove} always
   * applies. Deleting a whole passport removes all its permalinks without it.
   */
  private async removePermalink(permalink: Permalink, tx: DbSessionOptions): Promise<void> {
    const passport = await this.passportRepository.findOne(permalink.passportId);
    const siblings = PassportPermalinks.create(
      permalink.passportId,
      passport?.isDraft() ?? false,
      await this.permalinkRepository.findAllByPassportId(permalink.passportId, tx),
    );
    const changes = this.asConflict(() => siblings.remove(permalink.id));
    await this.permalinkRepository.deleteById(permalink.id, tx);
    for (const change of changes) {
      await this.permalinkRepository.save(change, tx);
    }
  }

  async listByOrganization(
    organizationId: string,
    pagination?: Pagination,
  ): Promise<{ items: PermalinkListItem[]; cursor: string | null }> {
    const result = await this.permalinkRepository.findAllByOrganizationId(organizationId, {
      pagination: {
        limit: pagination?.limit ?? undefined,
        cursor: pagination?.cursor ?? undefined,
      },
    });
    const items = await this.renderListItems(result.items, organizationId);
    return { items, cursor: result.pagination.cursor };
  }

  async listByPassport(
    passportId: string,
    pagination?: Pagination,
  ): Promise<{ items: PermalinkListItem[]; cursor: string | null }> {
    const result = await this.permalinkRepository.findPageByPassportId(passportId, {
      pagination: {
        limit: pagination?.limit ?? undefined,
        cursor: pagination?.cursor ?? undefined,
      },
    });
    const passport = await this.passportRepository.findOne(passportId);
    const items = await this.renderListItems(result.items, passport?.organizationId ?? null);
    return { items, cursor: result.pagination.cursor };
  }

  async getPermalinkSummariesByUpiIds(
    upiUuids: string[],
    organizationId: string,
  ): Promise<Map<string, { id: string; kind: PermalinkKindType; publicUrl: string }>> {
    if (upiUuids.length === 0) return new Map();
    const permalinks = await this.permalinkRepository.findLatestPermalinksByUpiIds(upiUuids);
    if (permalinks.size === 0) return new Map();
    const { branding, envUrl, gs1Identities } = await this.resolvePageContext(
      [...permalinks.values()],
      organizationId,
    );
    return new Map(
      [...permalinks].map(([upiUuid, permalink]) => [
        upiUuid,
        {
          id: permalink.id,
          kind: permalink.kind,
          publicUrl: this.resolveReadUrl(permalink, gs1Identities, branding, envUrl),
        },
      ]),
    );
  }
}

/**
 * A permalink is frozen once its passport is published and it has no published URL yet. A failed
 * branding load holds the freeze back: the URL would be pinned to the instance's fallback base
 * instead of the organization's own.
 */
function isDueForFreeze(
  permalink: Permalink,
  passport: Passport,
  branding: Branding | null,
): boolean {
  return permalink.publishedUrl === null && passport.isPublished() && branding !== null;
}

export function resolvePublicUrl(
  permalink: Permalink,
  branding: Branding | null,
  fallbackEnvUrl: string,
): string {
  const base = permalink.baseUrl ?? resolveFallbackBaseUrl(branding, fallbackEnvUrl).url;
  const slugOrId = permalink.slug ?? permalink.id;
  return `${base}/${slugOrId}`;
}

export function resolveGs1LinkPublicUrl(
  permalink: Permalink,
  gs1: Gs1Identity,
  branding: Branding | null,
  fallbackEnvUrl: string,
): string {
  const base = permalink.baseUrl ?? resolveFallbackBaseUrl(branding, fallbackEnvUrl).url;
  return buildGs1DigitalLink(baseUrlOrigin(base), {
    gtin: gs1.gtin,
    batch: gs1.batch,
    serial: gs1.serial,
    dataAttributes: permalink.gs1DataAttributes,
  });
}

export function resolvePresentationViewUrl(
  permalink: Permalink,
  branding: Branding | null,
  fallbackEnvUrl: string,
): string {
  const base = resolveFallbackBaseUrl(branding, fallbackEnvUrl).url;
  return `${base}/${permalink.slug ?? permalink.id}`;
}
