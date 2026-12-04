import type { ClientSession, Db } from "mongodb";
import { Injectable } from "@nestjs/common";
import { InjectConnection } from "@nestjs/mongoose";
import { NotFoundInDatabaseException } from "@open-dpp/exception";
import { Connection } from "mongoose";
import { ObjectId } from "mongodb";
import { idFilter } from "../../../lib/better-auth-id";
import { SESSION_COLLECTION } from "../../../auth/infrastructure/schemas/session.schema";
import { EMAIL_CHANGE_REQUEST_COLLECTION } from "../../../email-change-requests/infrastructure/schemas/email-change-request.schema";
import { GUEST_ACCESS_COLLECTION } from "../../../guest-access/infrastructure/schemas/guest-access.schema";

const USER_COLLECTION = "user";
const ACCOUNT_COLLECTION = "account";
const VERIFICATION_COLLECTION = "verification";
const API_KEY_COLLECTION = "apikey";
const MEMBER_COLLECTION = "member";
const INVITATION_COLLECTION = "invitation";
const TRACEABILITY_EVENT_COLLECTION = "traceability_events";
/** Rows of the OAuth Provider; the collections exist only once it was enabled. */
const TRUSTED_CLIENT_GRANT_COLLECTIONS = ["oauthAccessToken", "oauthRefreshToken", "oauthConsent"];

/**
 * Erases a User in one MongoDB transaction: the User, their Accounts and everything else that
 * only exists for them. Works on the raw collections, because most of them belong to better-auth and have
 * no domain entity.
 */
@Injectable()
export class UserErasureRepository {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  async erase(userId: string): Promise<void> {
    const db = this.db();
    const session = await this.connection.startSession();
    try {
      await session.withTransaction(async () => {
        await this.eraseIn(db, session, userId);
      });
    } finally {
      await session.endSession();
    }
  }

  private async eraseIn(db: Db, session: ClientSession, userId: string): Promise<void> {
    const email = await this.emailOf(db, session, userId);
    const byUserId = { userId: idFilter(userId) };
    await db.collection(SESSION_COLLECTION).deleteMany(byUserId, { session });
    await db.collection(ACCOUNT_COLLECTION).deleteMany(byUserId, { session });
    for (const name of TRUSTED_CLIENT_GRANT_COLLECTIONS) {
      await db.collection(name).deleteMany(byUserId, { session });
    }
    await db
      .collection(EMAIL_CHANGE_REQUEST_COLLECTION)
      .deleteMany({ userId: { $eq: userId } }, { session });
    // better-auth stores the user id as the value of a password-reset link
    await db
      .collection(VERIFICATION_COLLECTION)
      .deleteMany({ value: { $eq: userId } }, { session });
    // the organizations stay, even without an owner or any member
    await db.collection(MEMBER_COLLECTION).deleteMany(byUserId, { session });
    await db
      .collection(INVITATION_COLLECTION)
      .deleteMany(
        { $or: [{ inviterId: idFilter(userId) }, { email: { $eq: email } }] },
        { session },
      );
    // the access the user gave to other people stays theirs
    await db
      .collection(GUEST_ACCESS_COLLECTION)
      .deleteMany(
        { $or: [{ email: { $eq: email } }, { acceptedByUserId: { $eq: userId } }] },
        { session },
      );
    // otherwise the keys keep authenticating as the deleted user id
    await db
      .collection(API_KEY_COLLECTION)
      .deleteMany({ referenceId: idFilter(userId) }, { session });
    // a raw bulk write, like a migration's: the events stay with the user id, which nothing
    // links to a person any more, and erasing their ip involves no domain rule
    await db
      .collection(TRACEABILITY_EVENT_COLLECTION)
      .updateMany({ userId: { $eq: userId } }, { $set: { ip: null } }, { session });
    await db.collection(USER_COLLECTION).deleteOne({ _id: new ObjectId(userId) }, { session });
  }

  /** The email the user signed up or last changed to, in lower case like better-auth stores it. */
  private async emailOf(db: Db, session: ClientSession, userId: string): Promise<string> {
    const user = ObjectId.isValid(userId)
      ? await db
          .collection(USER_COLLECTION)
          .findOne({ _id: new ObjectId(userId) }, { session, projection: { email: 1 } })
      : null;
    if (!user) {
      throw new NotFoundInDatabaseException("User", userId);
    }
    return String(user.email).toLowerCase();
  }

  private db(): Db {
    const db = this.connection.db;
    if (!db) {
      throw new Error("Mongoose connection has no database handle");
    }
    return db;
  }
}
