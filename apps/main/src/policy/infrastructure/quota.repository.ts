import type { Model as MongooseModel } from "mongoose";
import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { DbSessionOptions } from "../../database/query-options";
import { Quota } from "../domain/quota";
import { QuotaDoc } from "./quota.schema";
import { PolicyDocSchemaVersion } from "./policy.schema";
import { NotFoundError } from "@open-dpp/exception";
import type { PolicyKey } from "@open-dpp/dto";

@Injectable()
export class QuotaRepository {
  private readonly quotaDoc: MongooseModel<QuotaDoc>;

  constructor(
    @InjectModel(QuotaDoc.name)
    quotaDoc: MongooseModel<QuotaDoc>,
  ) {
    this.quotaDoc = quotaDoc;
  }

  convertToDomain(quotaDoc: QuotaDoc): Quota {
    return Quota.loadFromDb({
      key: quotaDoc.key,
      organizationId: quotaDoc.organizationId,
      limit: quotaDoc.limit,
      count: quotaDoc.count,
      period: quotaDoc.period,
      lastSetBack: quotaDoc.lastSetBack,
    });
  }

  async findOneByOrganizationIdAndKey(
    organizationId: string,
    key: PolicyKey,
    options?: DbSessionOptions,
  ): Promise<Quota | undefined> {
    const quotaDoc = await this.findDoc(organizationId, key, options);
    if (!quotaDoc) {
      return undefined;
    }

    return this.convertToDomain(quotaDoc);
  }

  async findOneByOrganizationIdAndKeyOrFail(
    organizationId: string,
    key: PolicyKey,
    options?: DbSessionOptions,
  ): Promise<Quota> {
    const quota = await this.findOneByOrganizationIdAndKey(organizationId, key, options);
    if (!quota) {
      throw new NotFoundError(this.quotaDoc.modelName);
    }

    return quota;
  }

  async findAllByOrganizationId(organizationId: string): Promise<Quota[]> {
    const quotaDocs = await this.quotaDoc.find({ organizationId }).exec();
    return quotaDocs.map((quotaDoc) => this.convertToDomain(quotaDoc));
  }

  /**
   * Stores the quota as it is, the Usage included. Every call writes the document, for the reason
   * that `LimitRepository.update` gives: a Recount that finds the stored Usage right must still
   * conflict with another transaction that changes the same Usage.
   */
  async update(quota: Quota, options?: DbSessionOptions): Promise<Quota> {
    const quotaDoc =
      (await this.findDoc(quota.getOrganizationId(), quota.getKey(), options)) ??
      new this.quotaDoc();

    quotaDoc.set({
      _schemaVersion: PolicyDocSchemaVersion.v1_0_0,
      key: quota.getKey(),
      organizationId: quota.getOrganizationId(),
      limit: quota.getLimit(),
      count: quota.getCount(),
      period: quota.getPeriod(),
      lastSetBack: quota.getLastReset(),
    });
    quotaDoc.increment();

    return this.convertToDomain(await quotaDoc.save({ session: options?.session }));
  }

  private async findDoc(organizationId: string, key: PolicyKey, options?: DbSessionOptions) {
    return await this.quotaDoc
      .findOne({ key, organizationId })
      .session(options?.session ?? null)
      .exec();
  }
}
