import type { Model } from "mongoose";
import type { DbSessionOptions } from "../../database/query-options";
import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import {
  PendingIpErasureDocument,
  PendingIpErasureSchemaVersion,
} from "./pending-ip-erasure.document";

/** The ip erasure of a deleted User that is not finished, and when their deletion stored it. */
export interface PendingIpErasure {
  userId: string;
  createdAt: Date;
}

/** The ip erasures of deleted Users that are not finished, each known by the id of its User. */
@Injectable()
export class PendingIpErasuresRepository {
  constructor(
    @InjectModel(PendingIpErasureDocument.name)
    private readonly pendingIpErasureDocument: Model<PendingIpErasureDocument>,
  ) {}

  /** Stores the erasure of a User as pending. One that is pending already stays as it is. */
  async add(userId: string, options?: DbSessionOptions): Promise<void> {
    await this.pendingIpErasureDocument.updateOne(
      { _id: { $eq: userId } },
      {
        $setOnInsert: {
          _schemaVersion: PendingIpErasureSchemaVersion.v1_0_0,
          createdAt: new Date(),
        },
      },
      { upsert: true, session: options?.session },
    );
  }

  async findAll(): Promise<PendingIpErasure[]> {
    const pending = await this.pendingIpErasureDocument
      .find({}, { _id: true, createdAt: true })
      .lean();
    return pending.map(({ _id, createdAt }) => ({ userId: _id, createdAt }));
  }

  async remove(userId: string): Promise<void> {
    await this.pendingIpErasureDocument.deleteOne({ _id: { $eq: userId } });
  }
}
