import type { DbSessionOptions } from "../../../../database/query-options";
import { Inject, Injectable } from "@nestjs/common";
import { getConnectionToken } from "@nestjs/mongoose";
import { type Connection, Types } from "mongoose";
import { betterAuthCollection } from "../../../lib/better-auth-collection";
import { idFilter } from "../../../lib/better-auth-id";
import { SESSION_COLLECTION } from "../schemas/session.schema";

@Injectable()
export class SessionsRepository {
  constructor(
    @Inject(getConnectionToken())
    private readonly connection: Connection,
  ) {}

  async clearActiveOrganization(userId: string, organizationId: string): Promise<void> {
    const userIdValues: (string | Types.ObjectId)[] = [userId];
    if (Types.ObjectId.isValid(userId)) {
      userIdValues.push(new Types.ObjectId(userId));
    }
    await betterAuthCollection(this.connection, SESSION_COLLECTION).updateMany(
      {
        userId: { $in: userIdValues },
        activeOrganizationId: { $eq: organizationId },
      },
      { $set: { activeOrganizationId: null } },
    );
  }

  async deleteAllByUserId(userId: string, options?: DbSessionOptions): Promise<void> {
    await betterAuthCollection(this.connection, SESSION_COLLECTION).deleteMany(
      { userId: idFilter(userId) },
      { session: options?.session },
    );
  }
}
