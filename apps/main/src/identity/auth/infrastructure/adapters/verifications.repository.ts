import type { Connection } from "mongoose";
import type { DbSessionOptions } from "../../../../database/query-options";
import { Injectable } from "@nestjs/common";
import { InjectConnection } from "@nestjs/mongoose";
import { betterAuthCollection } from "../../../lib/better-auth-collection";

// Collection is created and named by better-auth; keep in sync with its modelName config.
export const VERIFICATION_COLLECTION = "verification";

/** better-auth's one-time tokens, like the link of a password reset. They have no domain entity. */
@Injectable()
export class VerificationsRepository {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  /** Deletes the password-reset links of a user: better-auth stores the user id as their value. */
  async deleteAllByUserId(userId: string, options?: DbSessionOptions): Promise<void> {
    await betterAuthCollection(this.connection, VERIFICATION_COLLECTION).deleteMany(
      { value: { $eq: userId } },
      { session: options?.session },
    );
  }
}
