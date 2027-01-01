import type { Connection } from "mongoose";
import { Injectable, Logger } from "@nestjs/common";
import { InjectConnection } from "@nestjs/mongoose";
import {
  DigitalProductDocumentStatusDto,
  DigitalProductDocumentTypes,
  LEGACY_PERMALINK_KIND,
  PermalinkKind,
} from "@open-dpp/dto";
import { EnvService } from "@open-dpp/env";
import { InstanceSettingsService } from "../../instance-settings/application/services/instance-settings.service";
import {
  type OrganizationLinkBases,
  resolveInstanceBaseUrl,
} from "../../permalink/application/services/base-url-resolver.service";
import {
  resolveGs1LinkPublicUrl,
  resolvePublicUrl,
} from "../../permalink/application/services/permalink.application.service";
import { Permalink } from "../../permalink/domain/permalink";
import { UniqueProductIdentifier } from "../../unique-product-identifier/domain/unique.product.identifier";
import { Migration } from "../domain/migration";

const PERMALINKS = "permalinks";
const PASSPORTS = "passports";
const PRESENTATION_CONFIGURATIONS = "presentation_configurations";
const UNIQUE_PRODUCT_IDENTIFIERS = "unique_product_identifiers";
const BRANDING = "branding";

type PassportStatus =
  (typeof DigitalProductDocumentStatusDto)[keyof typeof DigitalProductDocumentStatusDto];

interface PassportDocument {
  _id: unknown;
  organizationId: string;
  lastStatusChange?: { previousStatus?: PassportStatus | null; currentStatus?: PassportStatus };
}

interface PermalinkDocument {
  _id: unknown;
  kind?: string;
  passportId: string;
  organizationId?: string | null;
  publishedUrl?: string | null;
  isOfficial?: boolean;
  uniqueProductIdentifierId?: string | null;
  presentationConfigurationId?: string | null;
}

interface UrlContext {
  linkBases: OrganizationLinkBases;
  instanceBaseUrl: string;
}

function wasPublished(passport: PassportDocument, permalinks: PermalinkDocument[]): boolean {
  const { currentStatus, previousStatus } = passport.lastStatusChange ?? {};
  return (
    currentStatus === DigitalProductDocumentStatusDto.Published ||
    (currentStatus === DigitalProductDocumentStatusDto.Archived &&
      previousStatus === DigitalProductDocumentStatusDto.Published) ||
    permalinks.some((permalink) => typeof permalink.publishedUrl === "string")
  );
}

const isGs1Link = (permalink: PermalinkDocument) => permalink.kind === PermalinkKind.GS1_LINK;

/** The oldest gs1-link permalink, otherwise the oldest one. Expects the oldest permalink first. */
function inPreferenceOrder(permalinks: PermalinkDocument[]): PermalinkDocument[] {
  return [...permalinks.filter(isGs1Link), ...permalinks.filter((p) => !isGs1Link(p))];
}

/**
 * #1040: a passport with permalinks has exactly one official permalink, the one published to the
 * EU registry as its unique product identifier. Passports created before that carry none.
 *
 * Per passport without an official permalink:
 * - A draft takes its oldest gs1-link permalink, else its oldest permalink.
 * - A passport that was published takes its oldest frozen gs1-link permalink, else its oldest
 *   frozen permalink. If none is frozen, it takes the permalink a draft would take and freezes it,
 *   creating a default permalink first if there is none, so the identifier that was reachable
 *   before stays unchanged. A published URL, once set, is never touched.
 *
 * Writes to the raw collections: the domain update path would go through repositories and
 * services that need a request, and a published permalink is immutable there.
 */
@Injectable()
export class SetOfficialPermalinksMigration implements Migration {
  readonly id = "20261202113000-set-official-permalinks";
  private readonly logger = new Logger(SetOfficialPermalinksMigration.name);

  constructor(
    @InjectConnection() private readonly connection: Connection,
    private readonly instanceSettingsService: InstanceSettingsService,
    private readonly envService: EnvService,
  ) {}

  async up(): Promise<void> {
    await this.fillMissingPassportIds();

    const instanceBaseUrl = resolveInstanceBaseUrl(
      await this.instanceSettingsService.getSettings(),
      this.envService,
    );
    let changed = 0;
    for (const passportId of await this.passportIdsToCheck()) {
      if (await this.setOfficialPermalink(passportId, instanceBaseUrl)) {
        changed++;
      }
    }
    this.logger.log(`Set the official permalink of ${changed} passport(s)`);
  }

  /** Without a `passportId` the unique index on the official flag does not cover a permalink. */
  private async fillMissingPassportIds(): Promise<void> {
    const permalinks = this.connection.collection<PermalinkDocument>(PERMALINKS);
    let filled = 0;
    let unresolved = 0;
    const legacy = permalinks.find({ passportId: { $not: { $type: "string" } } });
    for await (const permalink of legacy) {
      const passportId = await this.resolvePassportId(permalink);
      if (passportId === null) {
        unresolved++;
        continue;
      }
      await permalinks.updateOne({ _id: permalink._id }, { $set: { passportId } });
      filled++;
    }
    this.logger.log(`Filled the passportId of ${filled} permalink(s)`);
    if (unresolved > 0) {
      this.logger.warn(`Skipped ${unresolved} permalink(s) without a passport`);
    }
  }

  private async resolvePassportId(permalink: PermalinkDocument): Promise<string | null> {
    if (permalink.presentationConfigurationId) {
      const config = await this.connection
        .collection<{ _id: string; referenceType?: string; referenceId?: string }>(
          PRESENTATION_CONFIGURATIONS,
        )
        .findOne({ _id: permalink.presentationConfigurationId });
      if (config?.referenceType === DigitalProductDocumentTypes.Passport && config.referenceId) {
        return config.referenceId;
      }
    }
    if (permalink.uniqueProductIdentifierId) {
      const upi = await this.connection
        .collection<{ _id: string; referenceId?: string }>(UNIQUE_PRODUCT_IDENTIFIERS)
        .findOne({ _id: permalink.uniqueProductIdentifierId });
      if (typeof upi?.referenceId === "string") {
        return upi.referenceId;
      }
    }
    return null;
  }

  /** Passports with permalinks but no official one, and published ones, which may have no permalink. */
  private async passportIdsToCheck(): Promise<string[]> {
    const ids = new Set<string>();
    const withoutOfficial = this.connection
      .collection(PERMALINKS)
      .aggregate<{ _id: string }>([
        { $match: { passportId: { $type: "string" } } },
        { $group: { _id: "$passportId", official: { $max: "$isOfficial" } } },
        { $match: { official: { $ne: true } } },
      ]);
    for await (const { _id } of withoutOfficial) {
      ids.add(_id);
    }
    const published = this.connection.collection<PassportDocument>(PASSPORTS).find(
      {
        $or: [
          { "lastStatusChange.currentStatus": DigitalProductDocumentStatusDto.Published },
          {
            "lastStatusChange.currentStatus": DigitalProductDocumentStatusDto.Archived,
            "lastStatusChange.previousStatus": DigitalProductDocumentStatusDto.Published,
          },
        ],
      },
      { projection: { _id: 1 } },
    );
    for await (const { _id } of published) {
      ids.add(String(_id));
    }
    return [...ids];
  }

  /** @returns whether the passport got an official permalink */
  private async setOfficialPermalink(
    passportId: string,
    instanceBaseUrl: string,
  ): Promise<boolean> {
    const passport = await this.connection
      .collection<PassportDocument>(PASSPORTS)
      .findOne({ _id: passportId as never });
    if (!passport) {
      this.logger.warn(`Skipped the permalinks of the missing passport ${passportId}`);
      return false;
    }
    const permalinks = await this.connection
      .collection<PermalinkDocument>(PERMALINKS)
      .find({ passportId })
      .sort({ createdAt: 1, _id: 1 })
      .toArray();
    if (permalinks.some((permalink) => permalink.isOfficial === true)) {
      return false;
    }

    const published = wasPublished(passport, permalinks);
    const frozen = permalinks.filter((permalink) => typeof permalink.publishedUrl === "string");
    if (!published) {
      return await this.markOfficial(inPreferenceOrder(permalinks)[0]);
    }
    if (frozen.length > 0) {
      return await this.markOfficial(inPreferenceOrder(frozen)[0]);
    }
    return await this.freezeOfficial(passport, permalinks, {
      linkBases: await this.loadLinkBases(passport.organizationId),
      instanceBaseUrl,
    });
  }

  private async markOfficial(permalink: PermalinkDocument | undefined): Promise<boolean> {
    if (!permalink) {
      return false;
    }
    await this.connection
      .collection<PermalinkDocument>(PERMALINKS)
      .updateOne({ _id: permalink._id as never }, { $set: { isOfficial: true } });
    return true;
  }

  /** Freezes and marks the permalink a draft would take, creating a default one if there is none. */
  private async freezeOfficial(
    passport: PassportDocument,
    permalinks: PermalinkDocument[],
    context: UrlContext,
  ): Promise<boolean> {
    if (permalinks.length === 0) {
      await this.createDefaultOfficial(passport, context);
      return true;
    }
    for (const candidate of inPreferenceOrder(permalinks)) {
      const publishedUrl = await this.computePublishedUrl(candidate, context);
      if (publishedUrl === null) {
        this.logger.warn(`Cannot freeze permalink ${String(candidate._id)}: no usable identifier`);
        continue;
      }
      await this.connection
        .collection<PermalinkDocument>(PERMALINKS)
        .updateOne(
          { _id: candidate._id as never, publishedUrl: { $in: [null, undefined] } as never },
          { $set: { publishedUrl, isOfficial: true, updatedAt: new Date() } },
        );
      return true;
    }
    return false;
  }

  private async createDefaultOfficial(
    passport: PassportDocument,
    context: UrlContext,
  ): Promise<void> {
    const passportId = String(passport._id);
    const config = await this.connection
      .collection<{ _id: unknown }>(PRESENTATION_CONFIGURATIONS)
      .findOne(
        { referenceType: DigitalProductDocumentTypes.Passport, referenceId: passportId },
        { sort: { createdAt: 1 } },
      );
    const created = Permalink.create({
      passportId,
      presentationConfigurationId: config ? String(config._id) : null,
      organizationId: passport.organizationId,
    });
    const frozen = created
      .withOfficial()
      .withPublishedUrl(resolvePublicUrl(created, context.linkBases, context.instanceBaseUrl));
    const { id, ...plain } = frozen.toPlain();
    await this.connection
      .collection(PERMALINKS)
      .insertOne({ _id: id as never, ...plain, _schemaVersion: "1.3.0" });
  }

  /** `null` if the permalink cannot be turned into a URL, such as a gs1-link without its identifier. */
  private async computePublishedUrl(
    permalink: PermalinkDocument,
    context: UrlContext,
  ): Promise<string | null> {
    const raw = await this.connection
      .collection(PERMALINKS)
      .findOne({ _id: permalink._id as never });
    const domain = Permalink.fromPlain({
      ...raw,
      id: String(permalink._id),
      kind: !raw?.kind || raw.kind === LEGACY_PERMALINK_KIND ? PermalinkKind.OPEN_DPP : raw.kind,
    });
    if (!isGs1Link(permalink)) {
      return resolvePublicUrl(domain, context.linkBases, context.instanceBaseUrl);
    }
    const identity = await this.loadGs1Identity(permalink.uniqueProductIdentifierId);
    return identity
      ? resolveGs1LinkPublicUrl(domain, identity, context.linkBases, context.instanceBaseUrl)
      : null;
  }

  private async loadGs1Identity(upiId: string | null | undefined) {
    if (!upiId) {
      return undefined;
    }
    const upi = await this.connection
      .collection<{
        _id: unknown;
        referenceId: string;
        type?: string;
        parts?: { key: string; value: string }[];
      }>(UNIQUE_PRODUCT_IDENTIFIERS)
      .findOne({ _id: upiId as never });
    if (!upi) {
      return undefined;
    }
    const part = (key: string) => upi.parts?.find((p) => p.key === key)?.value ?? null;
    return UniqueProductIdentifier.loadFromDb({
      uuid: String(upi._id),
      referenceId: upi.referenceId,
      type: upi.type as never,
      gtin: part("gtin"),
      batch: part("batch"),
      serial: part("serial"),
    }).gs1;
  }

  private async loadLinkBases(organizationId: string): Promise<OrganizationLinkBases> {
    const doc = await this.connection
      .collection<{ organizationId: string; permalinkBaseUrl?: string | null }>(BRANDING)
      .findOne({ organizationId });
    // Custom domains came later, so no organization can have one while this runs.
    return { customDomainUrl: null, brandingUrl: doc?.permalinkBaseUrl ?? null };
  }
}
