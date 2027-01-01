import type { Model as MongooseModel } from "mongoose";
import type { DbSessionOptions } from "../../database/query-options";
import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { ConflictError } from "@open-dpp/exception";
import { isDuplicateKeyErrorOnField } from "../../lib/mongo-errors";
import { convertToDomain, findOneOrFail, save } from "../../lib/repositories";
import { CustomDomain } from "../domain/custom-domain";
import { CustomDomainDoc, CustomDomainDocVersion } from "./custom-domain.schema";

@Injectable()
export class CustomDomainRepository {
  constructor(
    @InjectModel(CustomDomainDoc.name)
    private readonly customDomainDoc: MongooseModel<CustomDomainDoc>,
  ) {}

  private async fromPlain(plain: unknown): Promise<CustomDomain> {
    return CustomDomain.fromPlain(plain);
  }

  /** @throws ConflictError if the hostname is taken or the organization already has a domain */
  async save(domain: CustomDomain, options?: DbSessionOptions): Promise<CustomDomain> {
    try {
      return await save(
        domain,
        this.customDomainDoc,
        CustomDomainDocVersion.v1_0_0,
        this.fromPlain,
        undefined,
        options,
      );
    } catch (error) {
      if (isDuplicateKeyErrorOnField(error, "hostname")) {
        throw new ConflictError(`${domain.hostname} is already used by another organization`);
      }
      if (isDuplicateKeyErrorOnField(error, "organizationId")) {
        throw new ConflictError("The organization already has a custom domain");
      }
      throw error;
    }
  }

  async findOneOrFail(id: string, options?: DbSessionOptions): Promise<CustomDomain> {
    return await findOneOrFail(id, this.customDomainDoc, this.fromPlain, options);
  }

  /** The domain with this hostname, also if it was released. */
  async findOneByHostname(
    hostname: string,
    options?: DbSessionOptions,
  ): Promise<CustomDomain | null> {
    const doc = await this.customDomainDoc
      .findOne({ hostname: { $eq: hostname } })
      .session(options?.session ?? null);
    return doc ? await convertToDomain(doc, this.fromPlain) : null;
  }

  /** The domain the organization has right now, not one it released. */
  async findOneByOrganizationId(
    organizationId: string,
    options?: DbSessionOptions,
  ): Promise<CustomDomain | null> {
    const doc = await this.customDomainDoc
      .findOne({ organizationId: { $eq: organizationId }, releasedAt: null })
      .session(options?.session ?? null);
    return doc ? await convertToDomain(doc, this.fromPlain) : null;
  }

  /** All domains that are not released, sorted by hostname. */
  async findAll(): Promise<CustomDomain[]> {
    const docs = await this.customDomainDoc.find({ releasedAt: null }).sort({ hostname: 1 });
    return await Promise.all(docs.map((doc) => convertToDomain(doc, this.fromPlain)));
  }

  async deleteById(id: string, options?: DbSessionOptions): Promise<void> {
    await this.customDomainDoc.deleteOne({ _id: { $eq: id } }).session(options?.session ?? null);
  }
}
