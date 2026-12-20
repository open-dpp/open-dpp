import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { ConflictError, NotFoundInDatabaseException } from "@open-dpp/exception";
import { Model, type QueryFilter } from "mongoose";
import type { DbSessionOptions } from "../../../database/query-options";
import {
  CHALLENGE_SESSION_TIME_LIMIT_MS,
  type ChallengeSession,
} from "../../domain/challenge-session";
import {
  ChallengeSessionMapper,
  type ChallengeSessionPersistence,
} from "../mappers/challenge-session.mapper";
import {
  type ChallengeSessionDocument,
  ChallengeSessionDoc,
  ChallengeSessionSchemaVersion,
} from "../schemas/challenge-session.schema";

/**
 * Another request saved the Challenge Session after it was read, for example the poll of another
 * tab. Unlike a conflict the domain decides, trying again on a fresh read can succeed.
 */
export class ChallengeSessionChangedError extends ConflictError {
  constructor() {
    super("The Challenge Session was changed in the meantime, please reload it and try again");
  }
}

@Injectable()
export class ChallengeSessionRepository {
  constructor(
    @InjectModel(ChallengeSessionDoc.name)
    private readonly model: Model<ChallengeSessionDocument>,
  ) {}

  /**
   * Saves a new Challenge Session, or replaces a stored one if it still has the revision it was
   * read with. Otherwise another request appended entries in the meantime, for example the poll of
   * another tab, and writing would drop them: a `ChallengeSessionChangedError`. Callers reload and
   * decide again.
   * Returns the Challenge Session with its new revision, so continue with the returned one.
   */
  async save(session: ChallengeSession, options?: DbSessionOptions): Promise<ChallengeSession> {
    const persistence = {
      ...ChallengeSessionMapper.toPersistence(session),
      _schemaVersion: ChallengeSessionSchemaVersion.v1_1_0,
    };
    const saved =
      session.revision === undefined
        ? await this.insert({ ...persistence, revision: 0 }, options)
        : await this.replace(session.revision, persistence, options);
    return ChallengeSessionMapper.toDomain(saved);
  }

  private async insert(
    persistence: ChallengeSessionPersistence,
    options?: DbSessionOptions,
  ): Promise<ChallengeSessionPersistence> {
    const document = await new this.model(persistence).save({ session: options?.session });
    return document.toObject<ChallengeSessionPersistence>();
  }

  // Replacing drops fields that are no longer set, so the document always mirrors the entity.
  private async replace(
    revision: number,
    persistence: ChallengeSessionPersistence,
    options?: DbSessionOptions,
  ): Promise<ChallengeSessionPersistence> {
    const replaced = await this.model
      .findOneAndReplace(
        { _id: { $eq: persistence._id }, revision: { $eq: revision } },
        { ...persistence, revision: revision + 1 },
        { returnDocument: "after", session: options?.session },
      )
      .lean<ChallengeSessionPersistence>()
      .exec();
    if (!replaced) {
      throw new ChallengeSessionChangedError();
    }
    return replaced;
  }

  async findOneById(id: string, options?: DbSessionOptions): Promise<ChallengeSession | null> {
    return this.findOneWhere({ _id: { $eq: id } }, options);
  }

  async findAllByIds(ids: readonly string[]): Promise<ChallengeSession[]> {
    const documents = await this.model
      .find({ _id: { $in: [...ids] } })
      .lean<ChallengeSessionPersistence[]>()
      .exec();
    return documents.map((document) => ChallengeSessionMapper.toDomain(document));
  }

  /** The Challenge Session a request's Challenge cookie names, by the hash of its token. */
  async findOneByCookieTokenHash(
    cookieTokenHash: string,
    options?: DbSessionOptions,
  ): Promise<ChallengeSession | null> {
    return this.findOneWhere({ cookieTokenHash: { $eq: cookieTokenHash } }, options);
  }

  /** The Challenge Session a User is bound to. A User is only ever bound to one, when it is made. */
  async findOneByUserId(
    userId: string,
    options?: DbSessionOptions,
  ): Promise<ChallengeSession | null> {
    return this.findOneWhere({ userId: { $eq: userId } }, options);
  }

  /**
   * Every Challenge Session still within its time limit at `now`, ended or not: a throwaway User
   * stays signed in until the limit, even after the session ended.
   */
  async findAllWithinTimeLimitAt(
    now: Date,
    options?: DbSessionOptions,
  ): Promise<ChallengeSession[]> {
    const documents = await this.model
      .find({ startedAt: { $gt: new Date(now.getTime() - CHALLENGE_SESSION_TIME_LIMIT_MS) } })
      .session(options?.session ?? null)
      .lean<ChallengeSessionPersistence[]>()
      .exec();
    return documents.map((document) => ChallengeSessionMapper.toDomain(document));
  }

  async findOneByIdOrFail(id: string, options?: DbSessionOptions): Promise<ChallengeSession> {
    const session = await this.findOneById(id, options);
    if (!session) {
      throw new NotFoundInDatabaseException(ChallengeSessionDoc.name);
    }
    return session;
  }

  private async findOneWhere(
    filter: QueryFilter<ChallengeSessionDocument>,
    options?: DbSessionOptions,
  ): Promise<ChallengeSession | null> {
    const document = await this.model
      .findOne(filter)
      .session(options?.session ?? null)
      .lean<ChallengeSessionPersistence>()
      .exec();
    return document ? ChallengeSessionMapper.toDomain(document) : null;
  }
}
