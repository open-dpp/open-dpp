import type { Connection } from "mongoose";
import type { DbSessionOptions } from "../../../../database/query-options";
import { Injectable } from "@nestjs/common";
import { InjectConnection } from "@nestjs/mongoose";
import { betterAuthCollection } from "../../../lib/better-auth-collection";
import { idFilter } from "../../../lib/better-auth-id";

/**
 * Collections of better-auth's OAuth Provider plugin that hold what a User granted the Trusted
 * Client. They exist only once the OAuth Provider was enabled.
 */
export const TRUSTED_CLIENT_GRANT_COLLECTIONS = [
  "oauthAccessToken",
  "oauthRefreshToken",
  "oauthConsent",
] as const;

/** The tokens and the consent of the OAuth Provider. They have no domain entity. */
@Injectable()
export class TrustedClientGrantsRepository {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  async deleteAllByUserId(userId: string, options?: DbSessionOptions): Promise<void> {
    // one after the other: a transaction's session runs one operation at a time
    for (const name of TRUSTED_CLIENT_GRANT_COLLECTIONS) {
      await betterAuthCollection(this.connection, name).deleteMany(
        { userId: idFilter(userId) },
        { session: options?.session },
      );
    }
  }
}
