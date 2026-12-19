import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { NotFoundInDatabaseException } from "@open-dpp/exception";
import { Model } from "mongoose";
import type { DbSessionOptions } from "../../../database/query-options";
import type { AccessCode } from "../../domain/access-code";
import { AccessCodeMapper, type AccessCodePersistence } from "../mappers/access-code.mapper";
import {
  type AccessCodeDocument,
  AccessCodeDoc,
  AccessCodeSchemaVersion,
} from "../schemas/access-code.schema";

@Injectable()
export class AccessCodeRepository {
  constructor(
    @InjectModel(AccessCodeDoc.name)
    private readonly model: Model<AccessCodeDocument>,
  ) {}

  /** Stores a newly issued Access Code. */
  async insert(accessCode: AccessCode, options?: DbSessionOptions): Promise<AccessCode> {
    const document = await new this.model({
      ...AccessCodeMapper.toPersistence(accessCode),
      _schemaVersion: AccessCodeSchemaVersion.v1_0_0,
    }).save({ session: options?.session });
    return AccessCodeMapper.toDomain(document.toObject<AccessCodePersistence>());
  }

  /** Every Access Code, the most recently issued first. */
  async findAllNewestFirst(options?: DbSessionOptions): Promise<AccessCode[]> {
    const documents = await this.model
      .find({})
      .sort({ issuedAt: -1, _id: -1 })
      .session(options?.session ?? null)
      .lean<AccessCodePersistence[]>()
      .exec();
    return documents.map((document) => AccessCodeMapper.toDomain(document));
  }

  async findOneByIdOrFail(id: string, options?: DbSessionOptions): Promise<AccessCode> {
    const document = await this.model
      .findOne({ _id: { $eq: id } })
      .session(options?.session ?? null)
      .lean<AccessCodePersistence>()
      .exec();
    if (!document) {
      throw new NotFoundInDatabaseException(AccessCodeDoc.name);
    }
    return AccessCodeMapper.toDomain(document);
  }

  /** A code that is already gone counts as not found. */
  async delete(accessCode: AccessCode, options?: DbSessionOptions): Promise<void> {
    const { deletedCount } = await this.model
      .deleteOne({ _id: { $eq: accessCode.id } }, { session: options?.session })
      .exec();
    if (deletedCount === 0) {
      throw new NotFoundInDatabaseException(AccessCodeDoc.name);
    }
  }
}
