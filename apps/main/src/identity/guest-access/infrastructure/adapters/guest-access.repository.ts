import type { DbSessionOptions } from "../../../../database/query-options";
import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import {
  ConcurrentModificationError,
  NotFoundInDatabaseException,
  ValueError,
} from "@open-dpp/exception";
import { Model } from "mongoose";
import type { UserIdentity } from "../../../users/domain/user";
import { GuestAccess } from "../../domain/guest-access";
import { GuestAccessMapper, GuestAccessPersistence } from "../mappers/guest-access.mapper";
import {
  GuestAccessDocument,
  GuestAccess as GuestAccessSchemaClass,
  GuestAccessSchemaVersion,
} from "../schemas/guest-access.schema";

export const GUEST_ACCESS_ALREADY_EXISTS = "A guest access for this email already exists";

export const GUEST_ACCESS_CHANGED_MESSAGE =
  "The guest access was changed in the meantime, please reload and try again";

const MONGO_DUPLICATE_KEY_ERROR_CODE = 11000;

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === MONGO_DUPLICATE_KEY_ERROR_CODE
  );
}

export interface GuestAccessFilter {
  /** Only accesses accepted by this user. */
  acceptedByUserId?: string;
  /** Only accesses invited with this email (compared case-insensitively). */
  email?: string;
  /** `false`: not revoked, `true`: revoked only. Omitted: both. */
  revoked?: boolean;
}

@Injectable()
export class GuestAccessRepository {
  constructor(
    @InjectModel(GuestAccessSchemaClass.name)
    private readonly model: Model<GuestAccessDocument>,
  ) {}

  /**
   * Saves a new access, or replaces a stored one if it still has the revision the access was read
   * with. Otherwise somebody else changed it in the meantime, and writing would silently undo that
   * change, for example bring back an access which was just revoked. Callers reload the access and
   * decide again. Returns the access with its new revision, so continue with the returned one.
   */
  async save(guestAccess: GuestAccess): Promise<GuestAccess> {
    const persistence = {
      ...GuestAccessMapper.toPersistence(guestAccess),
      _schemaVersion: GuestAccessSchemaVersion.v1_0_0,
    };
    try {
      const saved =
        guestAccess.revision === undefined
          ? await this.insert({ ...persistence, revision: 0 })
          : await this.replace(guestAccess.revision, persistence);
      return GuestAccessMapper.toDomain(saved);
    } catch (error) {
      // The unique index decides when invitations race: only one live access per organization and email
      if (isDuplicateKeyError(error)) {
        throw new ValueError(GUEST_ACCESS_ALREADY_EXISTS);
      }
      throw error;
    }
  }

  private async insert(persistence: GuestAccessPersistence): Promise<GuestAccessPersistence> {
    const document = await new this.model(persistence).save();
    return document.toObject<GuestAccessPersistence>();
  }

  // Replacing drops fields that are no longer set, so the document always mirrors the entity.
  private async replace(
    revision: number,
    persistence: GuestAccessPersistence,
  ): Promise<GuestAccessPersistence> {
    const replaced = await this.model
      .findOneAndReplace(
        { _id: { $eq: persistence._id }, revision: { $eq: revision } },
        { ...persistence, revision: revision + 1 },
        { new: true },
      )
      .lean<GuestAccessPersistence>()
      .exec();
    if (!replaced) {
      throw new ConcurrentModificationError(GUEST_ACCESS_CHANGED_MESSAGE);
    }
    return replaced;
  }

  async findOneById(id: string): Promise<GuestAccess | null> {
    const document = await this.model
      .findOne({ _id: { $eq: id } })
      .lean<GuestAccessPersistence>()
      .exec();
    return document ? GuestAccessMapper.toDomain(document) : null;
  }

  async findOneByIdOrFail(id: string): Promise<GuestAccess> {
    const guestAccess = await this.findOneById(id);
    if (!guestAccess) {
      throw new NotFoundInDatabaseException(GuestAccessSchemaClass.name);
    }
    return guestAccess;
  }

  /**
   * Guest accesses of an organization, oldest first. Without a filter all of them are returned,
   * including pending and revoked ones. The domain decides with `isActiveFor` whether an access
   * actually grants anything, so filters only narrow the candidates.
   */
  async findAllByOrganizationId(
    organizationId: string,
    filter: GuestAccessFilter = {},
  ): Promise<GuestAccess[]> {
    const query: Record<string, unknown> = { organizationId: { $eq: organizationId } };
    if (filter.acceptedByUserId !== undefined) {
      query.acceptedByUserId = { $eq: filter.acceptedByUserId };
    }
    if (filter.email !== undefined) {
      query.email = { $eq: filter.email.trim().toLowerCase() };
    }
    if (filter.revoked !== undefined) {
      query.revokedAt = { $exists: filter.revoked };
    }
    const documents = await this.model
      .find(query)
      .sort({ createdAt: 1, _id: 1 })
      .lean<GuestAccessPersistence[]>()
      .exec();
    return documents.map((d) => GuestAccessMapper.toDomain(d));
  }

  /**
   * Deletes the accesses a user received: those invited with their email (compared
   * case-insensitively) and those they accepted, also under an earlier email. The accesses
   * the user gave to others are not touched.
   */
  async deleteAllReceivedBy(user: UserIdentity, options?: DbSessionOptions): Promise<void> {
    await this.model
      .deleteMany(
        {
          $or: [
            { email: { $eq: user.email.trim().toLowerCase() } },
            { acceptedByUserId: { $eq: user.id } },
          ],
        },
        options,
      )
      .exec();
  }
}
