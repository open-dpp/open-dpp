import { randomUUID } from "node:crypto";
import {
  CustomDomainHostnameSchema,
  CustomDomainStatus,
  type CustomDomainStatusType,
} from "@open-dpp/dto";
import { ConflictError, NotFoundError, parseOrThrow, ValueError } from "@open-dpp/exception";
import { z } from "zod";
import { IPersistable } from "../../aas/domain/persistable";
import { DateTime } from "../../lib/date-time";

const CustomDomainPlainSchema = z.object({
  id: z.uuid(),
  organizationId: z.string().min(1),
  hostname: z.string().min(1),
  dnsVerifiedAt: z.coerce.date().nullable(),
  activatedAt: z.coerce.date().nullable(),
  releasedAt: z.coerce.date().nullable(),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
});

type CustomDomainPlain = z.infer<typeof CustomDomainPlainSchema>;

/**
 * A hostname on which an organization shows its passports, and nothing else.
 *
 * It is reserved as soon as it is entered: whoever enters it first has it until they release it.
 * It becomes active once its DNS entry points to the instance and an HTTPS request over it has
 * reached open-dpp. From then on it stays active, even while its DNS entry is broken: a short
 * outage must not change the address of new links.
 *
 * A released domain is kept, so the instance still knows that this hostname must not show the
 * application. It never comes back to life; entering its hostname again creates a new one.
 */
export class CustomDomain implements IPersistable {
  private constructor(
    public readonly id: string,
    public readonly organizationId: string,
    public readonly hostname: string,
    public readonly dnsVerifiedAt: Date | null,
    public readonly activatedAt: Date | null,
    public readonly releasedAt: Date | null,
    public readonly createdAt: Date,
    public readonly updatedAt: Date,
  ) {}

  /**
   * @param data.instanceHostnames the hostnames the instance itself is reached on
   * @throws ValueError if the hostname is no subdomain or belongs to the instance
   */
  static create(data: {
    organizationId: string;
    hostname: string;
    instanceHostnames: readonly string[];
    now?: Date;
  }): CustomDomain {
    const hostname = parseOrThrow(CustomDomainHostnameSchema, data.hostname, "custom domain");
    const belongsToInstance = data.instanceHostnames.some(
      (instance) => hostname === instance || hostname.endsWith(`.${instance}`),
    );
    if (belongsToInstance) {
      throw new ValueError(`${hostname} belongs to this instance and cannot be a custom domain`);
    }
    const now = data.now ?? DateTime.now();
    return new CustomDomain(
      randomUUID(),
      data.organizationId,
      hostname,
      null,
      null,
      null,
      now,
      now,
    );
  }

  static fromPlain(data: unknown): CustomDomain {
    const plain = parseOrThrow(CustomDomainPlainSchema, data, "custom domain");
    return CustomDomain.fromParsed(plain);
  }

  private static fromParsed(plain: CustomDomainPlain): CustomDomain {
    return new CustomDomain(
      plain.id,
      plain.organizationId,
      plain.hostname,
      plain.dnsVerifiedAt,
      plain.activatedAt,
      plain.releasedAt,
      plain.createdAt,
      plain.updatedAt,
    );
  }

  toPlain(): CustomDomainPlain {
    return {
      id: this.id,
      organizationId: this.organizationId,
      hostname: this.hostname,
      dnsVerifiedAt: this.dnsVerifiedAt,
      activatedAt: this.activatedAt,
      releasedAt: this.releasedAt,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
    };
  }

  get url(): string {
    return `https://${this.hostname}`;
  }

  get status(): CustomDomainStatusType {
    if (this.activatedAt) {
      return CustomDomainStatus.ACTIVE;
    }
    return this.dnsVerifiedAt ? CustomDomainStatus.PENDING_HTTPS : CustomDomainStatus.PENDING_DNS;
  }

  isReleased(): boolean {
    return this.releasedAt !== null;
  }

  isActive(): boolean {
    return !this.isReleased() && this.activatedAt !== null;
  }

  /**
   * Whether the reverse proxy may get a certificate for the domain. Not before the DNS entry was
   * seen to point to the instance: until then the certificate authority could not reach it.
   */
  mayHaveCertificate(): boolean {
    return !this.isReleased() && this.dnsVerifiedAt !== null;
  }

  /**
   * A custom domain shows the passports of its own organization only.
   *
   * @throws NotFoundError for any other organization, as if the passport did not exist
   */
  assertServes(organizationId: string): void {
    if (!this.isActive() || organizationId !== this.organizationId) {
      throw new NotFoundError(`Not found on ${this.hostname}`);
    }
  }

  /**
   * Records whether the DNS entry points to the instance. An active domain stays as it is.
   *
   * @throws ConflictError if the domain was released
   */
  withDnsCheck(passed: boolean, now: Date = DateTime.now()): CustomDomain {
    this.assertNotReleased();
    if (this.isActive() || passed === (this.dnsVerifiedAt !== null)) {
      return this;
    }
    return this.with({ dnsVerifiedAt: passed ? now : null, updatedAt: now });
  }

  /**
   * Records that an HTTPS request over the domain has reached open-dpp.
   *
   * @throws ConflictError if the domain was released or its DNS entry is not verified
   */
  withHttpsVerified(now: Date = DateTime.now()): CustomDomain {
    this.assertNotReleased();
    if (this.dnsVerifiedAt === null) {
      throw new ConflictError(`The DNS entry of ${this.hostname} is not verified yet`);
    }
    return this.isActive() ? this : this.with({ activatedAt: now, updatedAt: now });
  }

  /** @throws ConflictError if the domain was released before */
  release(now: Date = DateTime.now()): CustomDomain {
    this.assertNotReleased();
    return this.with({ releasedAt: now, updatedAt: now });
  }

  private assertNotReleased(): void {
    if (this.isReleased()) {
      throw new ConflictError(`${this.hostname} was removed in the meantime`);
    }
  }

  private with(changes: Partial<CustomDomainPlain>): CustomDomain {
    return CustomDomain.fromParsed({ ...this.toPlain(), ...changes });
  }
}
