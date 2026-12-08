import type { Model } from "mongoose";
import type { DbSessionOptions } from "../../database/query-options";
import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { PendingIpCheckDocument, PendingIpCheckSchemaVersion } from "./pending-ip-check.document";

/** The check of an event's ip that is not finished: the event, and the User to look up. */
export interface PendingIpCheck {
  eventId: string;
  userId: string;
}

/** The ip checks of stored events that are not finished, each known by the id of its event. */
@Injectable()
export class PendingIpChecksRepository {
  constructor(
    @InjectModel(PendingIpCheckDocument.name)
    private readonly pendingIpCheckDocument: Model<PendingIpCheckDocument>,
  ) {}

  /** Stores the check of an event as pending. One that is pending already stays as it is. */
  async add(check: PendingIpCheck, options?: DbSessionOptions): Promise<void> {
    await this.pendingIpCheckDocument.updateOne(
      { _id: { $eq: check.eventId } },
      {
        $setOnInsert: {
          _schemaVersion: PendingIpCheckSchemaVersion.v1_0_0,
          userId: check.userId,
          createdAt: new Date(),
        },
      },
      { upsert: true, session: options?.session },
    );
  }

  async findAll(): Promise<PendingIpCheck[]> {
    const pending = await this.pendingIpCheckDocument.find({}, { _id: true, userId: true }).lean();
    return pending.map(({ _id, userId }) => ({ eventId: _id, userId }));
  }

  async remove(eventId: string): Promise<void> {
    await this.pendingIpCheckDocument.deleteOne({ _id: { $eq: eventId } });
  }

  /** Removes the checks of these events, and no other check of their Users. */
  async removeAll(eventIds: string[]): Promise<void> {
    await this.pendingIpCheckDocument.deleteMany({ _id: { $in: eventIds } });
  }
}
