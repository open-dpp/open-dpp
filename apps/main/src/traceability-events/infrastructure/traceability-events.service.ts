import type { Model } from "mongoose";
import type { DbSessionOptions } from "../../database/query-options";
import type { TraceabilityEvent } from "../domain/traceability-event";
import type { TraceabilityEventType_TYPE } from "../domain/traceability-event-type.enum";
import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { TraceabilityEventWrapper } from "../domain/traceability-event-wrapper";
import { TraceabilityEventDocument } from "./traceability-event.document";

/** Which of a user's events that still carry an ip to load: at most `limit`, after `afterId`. */
export interface EventsWithIpPage {
  limit: number;
  afterId?: string;
}

@Injectable()
export class TraceabilityEventsService {
  private traceabilityEventDocument: Model<TraceabilityEventDocument>;

  constructor(
    @InjectModel(TraceabilityEventDocument.name)
    traceabilityEventDocument: Model<TraceabilityEventDocument>,
  ) {
    this.traceabilityEventDocument = traceabilityEventDocument;
  }

  async create<T extends TraceabilityEvent>(
    dppEvent: TraceabilityEventWrapper<T>,
    options?: DbSessionOptions,
  ) {
    const [newTraceabilityEvent] = await this.traceabilityEventDocument.create(
      [
        {
          _id: dppEvent.id,
          createdAt: dppEvent.createdAt,
          updatedAt: new Date(), // Always set updatedAt to current time when creating a new event
          ip: dppEvent.ip,
          data: dppEvent.data,
          userId: dppEvent.userId,
          itemId: dppEvent.itemId,
          chargeId: dppEvent.chargeId,
          organizationId: dppEvent.organizationId,
          geolocation: dppEvent.geolocation,
          type: dppEvent.type,
        },
      ],
      { session: options?.session },
    );
    return TraceabilityEventWrapper.loadFromDb<T>({
      _id: newTraceabilityEvent.id,
      createdAt: newTraceabilityEvent.createdAt,
      updatedAt: newTraceabilityEvent.updatedAt,
      ip: newTraceabilityEvent.ip,
      userId: newTraceabilityEvent.userId,
      itemId: newTraceabilityEvent.itemId,
      chargeId: newTraceabilityEvent.chargeId,
      organizationId: newTraceabilityEvent.organizationId,
      geolocation: newTraceabilityEvent.geolocation,
      type: newTraceabilityEvent.type,
      data: newTraceabilityEvent.data as T,
    });
  }

  async findById(id: string) {
    // The type argument asserts full documents. Without it mongoose types the result by the
    // projection, which selects none of the other fields the loader reads: ip, userId, itemId,
    // organizationId and type are undefined on the result, chargeId and geolocation are null.
    const foundDocs = await this.traceabilityEventDocument
      .find<TraceabilityEventDocument>(
        { _id: id },
        {
          _id: true,
          data: true,
          createdAt: true,
          updatedAt: true,
        },
      )
      .exec();
    return foundDocs.map((dm) => TraceabilityEventWrapper.loadFromDb(dm));
  }

  async findByDataType(type: TraceabilityEventType_TYPE) {
    const foundData = await this.traceabilityEventDocument
      .find({
        "data.type": type,
      })
      .exec();
    return foundData.map((dm) => TraceabilityEventWrapper.loadFromDb(dm));
  }

  /** The events of a user that still carry the ip of their request, ordered by id. */
  async findWithIpByUserId(
    userId: string,
    page: EventsWithIpPage,
    options?: DbSessionOptions,
  ): Promise<TraceabilityEventWrapper<TraceabilityEvent>[]> {
    const foundDocs = await this.traceabilityEventDocument
      .find({
        userId: { $eq: userId },
        ip: { $ne: null },
        ...(page.afterId === undefined ? {} : { _id: { $gt: page.afterId } }),
      })
      .sort({ _id: 1 })
      .limit(page.limit)
      .session(options?.session ?? null)
      .lean<TraceabilityEventDocument[]>()
      .exec();
    return foundDocs.map((dm) => TraceabilityEventWrapper.loadFromDb(dm));
  }

  /**
   * Persists events that were changed through their domain methods, each as it is now. An event
   * carries its own `updatedAt`, so this does not set one.
   */
  async updateAll(
    events: TraceabilityEventWrapper<TraceabilityEvent>[],
    options?: DbSessionOptions,
  ): Promise<void> {
    if (events.length === 0) {
      return;
    }
    await this.traceabilityEventDocument.bulkWrite(
      events.map((event) => ({
        updateOne: {
          filter: { _id: { $eq: event.id } },
          update: {
            $set: {
              createdAt: event.createdAt,
              updatedAt: event.updatedAt,
              ip: event.ip,
              userId: event.userId,
              itemId: event.itemId,
              chargeId: event.chargeId,
              organizationId: event.organizationId,
              geolocation: event.geolocation,
              type: event.type,
              data: event.data,
            },
          },
          timestamps: false,
        },
      })),
      { session: options?.session },
    );
  }
}
