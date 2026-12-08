import type { Model } from "mongoose";
import type { DbSessionOptions } from "../../database/query-options";
import type { TraceabilityEvent } from "../domain/traceability-event";
import type { TraceabilityEventType_TYPE } from "../domain/traceability-event-type.enum";
import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { UsersRepository } from "../../identity/users/infrastructure/adapters/users.repository";
import { TraceabilityEventWrapper } from "../domain/traceability-event-wrapper";
import { TraceabilityEventDocument } from "./traceability-event.document";

@Injectable()
export class TraceabilityEventsService {
  private traceabilityEventDocument: Model<TraceabilityEventDocument>;
  private readonly usersRepository: UsersRepository;

  constructor(
    @InjectModel(TraceabilityEventDocument.name)
    traceabilityEventDocument: Model<TraceabilityEventDocument>,
    usersRepository: UsersRepository,
  ) {
    this.traceabilityEventDocument = traceabilityEventDocument;
    this.usersRepository = usersRepository;
  }

  async create<T extends TraceabilityEvent>(dppEvent: TraceabilityEventWrapper<T>) {
    const newTraceabilityEvent = await this.traceabilityEventDocument.create({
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
    });
    const ipErased = await this.eraseIpIfUserIsGone(newTraceabilityEvent);
    return TraceabilityEventWrapper.loadFromDb<T>({
      _id: newTraceabilityEvent.id,
      createdAt: newTraceabilityEvent.createdAt,
      updatedAt: newTraceabilityEvent.updatedAt,
      ip: ipErased ? null : newTraceabilityEvent.ip,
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
    const foundDocs = await this.traceabilityEventDocument
      .find(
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

  /**
   * Clears the ip of an event whose user was deleted meanwhile: its request was authenticated
   * while the user existed. The user is looked up after the event is stored, never before. That
   * way either the deletion sees the event, or the event was stored after the deletion's commit
   * and finds no user here.
   *
   * A lookup that fails is passed on and clears nothing: a failed query never counts as the
   * user being gone.
   */
  private async eraseIpIfUserIsGone(event: {
    userId: string | null;
    ip: string | null;
  }): Promise<boolean> {
    if (!event.userId || !event.ip) {
      return false;
    }
    if (await this.usersRepository.existsById(event.userId)) {
      return false;
    }
    await this.eraseIpOfUser(event.userId);
    return true;
  }

  /**
   * Clears the ip of every event of a user, for the erasure of that user. The events stay, with
   * their user id.
   *
   * The deletion of a user calls it twice: in its transaction, and again after the commit for
   * the events that were stored while the transaction ran, which the transaction does not see.
   */
  async eraseIpOfUser(userId: string, options?: DbSessionOptions): Promise<void> {
    await this.traceabilityEventDocument.updateMany(
      { userId: { $eq: userId } },
      { $set: { ip: null } },
      // the event itself did not change: its updatedAt stays
      { session: options?.session, timestamps: false },
    );
  }
}
