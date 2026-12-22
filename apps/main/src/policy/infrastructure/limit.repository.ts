import type { Model as MongooseModel } from "mongoose";
import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { DbSessionOptions } from "../../database/query-options";
import { Limit } from "../domain/limit";
import { LimitDoc } from "./limit.schema";
import { PolicyDocSchemaVersion } from "./policy.schema";
import { NotFoundError } from "@open-dpp/exception";
import type { PolicyKey } from "@open-dpp/dto";

@Injectable()
export class LimitRepository {
  private readonly limitDoc: MongooseModel<LimitDoc>;

  constructor(
    @InjectModel(LimitDoc.name)
    limitDoc: MongooseModel<LimitDoc>,
  ) {
    this.limitDoc = limitDoc;
  }

  convertToDomain(limitDoc: LimitDoc): Limit {
    return Limit.loadFromDb({
      key: limitDoc.key,
      organizationId: limitDoc.organizationId,
      limit: limitDoc.limit,
      // a document of an older release has none
      count: limitDoc.count ?? undefined,
    });
  }

  async findOneByOrganizationIdAndKey(
    organizationId: string,
    key: PolicyKey,
    options?: DbSessionOptions,
  ): Promise<Limit | undefined> {
    const limitDoc = await this.findDoc(organizationId, key, options);
    if (!limitDoc) {
      return undefined;
    }

    return this.convertToDomain(limitDoc);
  }

  async findOneByOrganizationIdAndKeyOrFail(
    organizationId: string,
    key: PolicyKey,
    options?: DbSessionOptions,
  ): Promise<Limit> {
    const limit = await this.findOneByOrganizationIdAndKey(organizationId, key, options);
    if (!limit) {
      throw new NotFoundError(this.limitDoc.modelName);
    }

    return limit;
  }

  async findAllByOrganizationId(organizationId: string): Promise<Limit[]> {
    const limitDocs = await this.limitDoc.find({ organizationId }).exec();
    return limitDocs.map((limitDoc) => this.convertToDomain(limitDoc));
  }

  /**
   * Stores the limit as it is, the Usage included. A limit whose Usage is not counted yet keeps
   * the document without one.
   *
   * Every call writes the document, also when the limit is stored like this already. A Recount
   * that finds the stored Usage right must still conflict with another transaction that changes
   * the same Usage at the same time: MongoDB then aborts one of the two, and it runs again.
   * Without that write, a Recount that counted earlier and stores later would bring back a Usage
   * that is out of date.
   */
  async update(limit: Limit, options?: DbSessionOptions): Promise<Limit> {
    const limitDoc =
      (await this.findDoc(limit.getOrganizationId(), limit.getKey(), options)) ??
      new this.limitDoc();

    limitDoc.set({
      key: limit.getKey(),
      organizationId: limit.getOrganizationId(),
      limit: limit.getLimit(),
      ...(limit.needsRecount()
        ? { _schemaVersion: PolicyDocSchemaVersion.v1_0_0 }
        : { _schemaVersion: PolicyDocSchemaVersion.v1_1_0, count: limit.getCount() }),
    });
    // Mongoose sends nothing for a document without a changed field. Raising its version (`__v`)
    // is the write that is always sent.
    limitDoc.increment();

    return this.convertToDomain(await limitDoc.save({ session: options?.session }));
  }

  private async findDoc(organizationId: string, key: PolicyKey, options?: DbSessionOptions) {
    return await this.limitDoc
      .findOne({ key, organizationId })
      .session(options?.session ?? null)
      .exec();
  }
}
