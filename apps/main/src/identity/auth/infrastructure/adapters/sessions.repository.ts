import type { DbSessionOptions } from "../../../../database/query-options";
import { Inject, Injectable } from "@nestjs/common";
import { getConnectionToken } from "@nestjs/mongoose";
import type { Connection } from "mongoose";
import { betterAuthCollection } from "../../../lib/better-auth-collection";
import { idFilter } from "../../../lib/better-auth-id";
import { SESSION_COLLECTION } from "../schemas/session.schema";

@Injectable()
export class SessionsRepository {
  constructor(
    @Inject(getConnectionToken())
    private readonly connection: Connection,
  ) {}

  async clearActiveOrganization(
    userId: string,
    organizationId: string,
    options?: DbSessionOptions,
  ): Promise<void> {
    await betterAuthCollection(this.connection, SESSION_COLLECTION).updateMany(
      {
        userId: idFilter(userId),
        activeOrganizationId: { $eq: organizationId },
      },
      { $set: { activeOrganizationId: null } },
      { session: options?.session },
    );
  }

  async deleteAllByUserId(userId: string, options?: DbSessionOptions): Promise<void> {
    await betterAuthCollection(this.connection, SESSION_COLLECTION).deleteMany(
      { userId: idFilter(userId) },
      { session: options?.session },
    );
  }
}
