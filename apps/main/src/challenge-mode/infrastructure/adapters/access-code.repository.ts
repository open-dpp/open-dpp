import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { ConflictError, NotFoundInDatabaseException } from "@open-dpp/exception";
import { Model } from "mongoose";
import type { DbSessionOptions } from "../../../database/query-options";
import type { AccessCode } from "../../domain/access-code";
import { AccessCodeMapper, type AccessCodePersistence } from "../mappers/access-code.mapper";
import {
  type AccessCodeDocument,
  AccessCodeDoc,
  AccessCodeSchemaVersion,
} from "../schemas/access-code.schema";

const ACCESS_CODE_CHANGED_MESSAGE =
  "The Access Code was changed in the meantime, please reload it and try again";

@Injectable()
export class AccessCodeRepository {
  constructor(
    @InjectModel(AccessCodeDoc.name)
    private readonly model: Model<AccessCodeDocument>,
  ) {}

  /** Stores a newly issued Access Code at revision 0. */
  async insert(accessCode: AccessCode, options?: DbSessionOptions): Promise<AccessCode> {
    const document = await new this.model({
      ...AccessCodeMapper.toPersistence(accessCode),
      revision: 0,
      _schemaVersion: AccessCodeSchemaVersion.v1_0_0,
    }).save({ session: options?.session });
    return AccessCodeMapper.toDomain(document.toObject<AccessCodePersistence>());
  }

  /**
   * Replaces a stored Access Code if it still has the revision it was read with. Otherwise another
   * start used it or gave it back in the meantime: a `ConflictError`, and nothing is written.
   * Returns the Access Code with its new revision.
   */
  async save(accessCode: AccessCode, options?: DbSessionOptions): Promise<AccessCode> {
    const { revision } = accessCode;
    if (revision === undefined) {
      throw new ConflictError(`Access Code ${accessCode.id} was never stored`);
    }
    // Replacing drops fields that are no longer set, so a released code loses its use
    const replaced = await this.model
      .findOneAndReplace(
        { _id: { $eq: accessCode.id }, revision: { $eq: revision } },
        {
          ...AccessCodeMapper.toPersistence(accessCode),
          revision: revision + 1,
          _schemaVersion: AccessCodeSchemaVersion.v1_0_0,
        },
        { returnDocument: "after", session: options?.session },
      )
      .lean<AccessCodePersistence>()
      .exec();
    if (!replaced) {
      throw new ConflictError(ACCESS_CODE_CHANGED_MESSAGE);
    }
    return AccessCodeMapper.toDomain(replaced);
  }

  /** The code whose characters hash to this, as a start looks it up. */
  async findOneByCodeHash(
    codeHash: string,
    options?: DbSessionOptions,
  ): Promise<AccessCode | null> {
    const document = await this.model
      .findOne({ codeHash: { $eq: codeHash } })
      .session(options?.session ?? null)
      .lean<AccessCodePersistence>()
      .exec();
    return document ? AccessCodeMapper.toDomain(document) : null;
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

  /**
   * Deletes the code only if it is unchanged since it was read, so a start that used it in the
   * meantime keeps it: a `ConflictError`. A code that is already gone counts as not found.
   */
  async delete(accessCode: AccessCode, options?: DbSessionOptions): Promise<void> {
    const { deletedCount } = await this.model
      .deleteOne(
        { _id: { $eq: accessCode.id }, revision: { $eq: accessCode.revision } },
        { session: options?.session },
      )
      .exec();
    if (deletedCount > 0) {
      return;
    }
    const stillThere = await this.model
      .exists({ _id: { $eq: accessCode.id } })
      .session(options?.session ?? null);
    if (stillThere) {
      throw new ConflictError(ACCESS_CODE_CHANGED_MESSAGE);
    }
    throw new NotFoundInDatabaseException(AccessCodeDoc.name);
  }
}
