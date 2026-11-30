import type { Connection } from "mongoose";
import { Injectable, Logger } from "@nestjs/common";
import { InjectConnection } from "@nestjs/mongoose";
import { SESSION_COLLECTION } from "../../identity/auth/infrastructure/schemas/session.schema";
import { extractMongoErrorCode } from "../../lib/mongo-errors";
import { Migration } from "../domain/migration";

const MONGO_NAMESPACE_NOT_FOUND_ERROR_CODE = 26;

interface SessionIndex {
  field: string;
  unique: boolean;
  /** Set for a TTL index: MongoDB deletes a document this many seconds after the date in `field`. */
  expireAfterSeconds?: number;
}

export const SESSION_INDEXES: ReadonlyArray<SessionIndex> = [
  // better-auth looks the session up by its token on every authenticated request.
  { field: "token", unique: true },
  // Listing and revoking the sessions of a user, and SessionsRepository.clearActiveOrganization.
  { field: "userId", unique: false },
  // better-auth deletes an expired session only when its cookie comes back. MongoDB deletes the
  // others: `expiresAt` is the moment the session ends, so they expire after 0 seconds.
  { field: "expiresAt", unique: false, expireAfterSeconds: 0 },
];

interface ExistingIndex {
  name?: string;
  key: Record<string, unknown>;
  unique?: boolean;
  expireAfterSeconds?: number;
}

/**
 * better-auth creates the session collection but no index on it. SessionSchema declares
 * indexes, but the app never registers the schema with Mongoose, so they were never built:
 * every request scanned the collection for its token, and expired sessions stayed forever.
 *
 * This migration builds the three indexes. An index on the same field with other options, say
 * one created by hand, is dropped and created again with the options above.
 *
 * Expired sessions are already treated as signed out by the previous release, so it reads the
 * data the TTL index leaves the same way.
 */
@Injectable()
export class CreateSessionIndexesMigration implements Migration {
  readonly id = "20261130093941-create-session-indexes";
  private readonly logger = new Logger(CreateSessionIndexesMigration.name);

  constructor(@InjectConnection() private readonly connection: Connection) {}

  async up(): Promise<void> {
    const sessions = this.connection.collection(SESSION_COLLECTION);
    const existingIndexes = await this.existingIndexes();

    for (const index of SESSION_INDEXES) {
      const existing = existingIndexes.find((candidate) => isOnField(candidate, index.field));
      if (existing && hasOptions(existing, index)) {
        continue;
      }
      if (existing?.name) {
        await sessions.dropIndex(existing.name);
        this.logger.log(`Dropped the session index ${existing.name}: its options differ`);
      }
      const name = await sessions.createIndex(
        { [index.field]: 1 },
        {
          unique: index.unique,
          ...(index.expireAfterSeconds === undefined
            ? {}
            : { expireAfterSeconds: index.expireAfterSeconds }),
        },
      );
      this.logger.log(`Created the session index ${name}`);
    }
  }

  private async existingIndexes(): Promise<ExistingIndex[]> {
    try {
      return (await this.connection.collection(SESSION_COLLECTION).indexes()) as ExistingIndex[];
    } catch (error) {
      if (extractMongoErrorCode(error) === MONGO_NAMESPACE_NOT_FOUND_ERROR_CODE) {
        return [];
      }
      throw error;
    }
  }
}

function isOnField(index: ExistingIndex, field: string): boolean {
  const keys = Object.entries(index.key);
  return keys.length === 1 && keys[0][0] === field && keys[0][1] === 1;
}

function hasOptions(existing: ExistingIndex, wanted: SessionIndex): boolean {
  return (
    (existing.unique ?? false) === wanted.unique &&
    existing.expireAfterSeconds === wanted.expireAfterSeconds
  );
}
