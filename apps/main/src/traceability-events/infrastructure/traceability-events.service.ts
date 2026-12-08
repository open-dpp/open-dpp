import type { Model } from "mongoose";
import type { DbSessionOptions } from "../../database/query-options";
import type { TraceabilityEvent } from "../domain/traceability-event";
import type { TraceabilityEventType_TYPE } from "../domain/traceability-event-type.enum";
import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { UsersRepository } from "../../identity/users/infrastructure/adapters/users.repository";
import { TraceabilityEventWrapper } from "../domain/traceability-event-wrapper";
import {
  PendingIpErasureDocument,
  PendingIpErasureSchemaVersion,
} from "./pending-ip-erasure.document";
import { TraceabilityEventDocument } from "./traceability-event.document";

/** How often a running process tries to finish the ip erasures that are still pending. */
export const IP_ERASURE_RETRY_INTERVAL_MS = 5 * 60_000;

@Injectable()
export class TraceabilityEventsService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(TraceabilityEventsService.name);
  private traceabilityEventDocument: Model<TraceabilityEventDocument>;
  private readonly pendingIpErasureDocument: Model<PendingIpErasureDocument>;
  private readonly usersRepository: UsersRepository;
  private ipErasureRetryTimer: NodeJS.Timeout | undefined;

  constructor(
    @InjectModel(TraceabilityEventDocument.name)
    traceabilityEventDocument: Model<TraceabilityEventDocument>,
    @InjectModel(PendingIpErasureDocument.name)
    pendingIpErasureDocument: Model<PendingIpErasureDocument>,
    usersRepository: UsersRepository,
  ) {
    this.traceabilityEventDocument = traceabilityEventDocument;
    this.pendingIpErasureDocument = pendingIpErasureDocument;
    this.usersRepository = usersRepository;
  }

  /**
   * Finishes the pending ip erasures without the request of a deletion: once now, for a process
   * that died after the commit of a deletion, and then every few minutes, for a pass that failed.
   */
  async onApplicationBootstrap(): Promise<void> {
    await this.retryIpErasures();
    this.ipErasureRetryTimer = setInterval(
      () => void this.retryIpErasures(),
      IP_ERASURE_RETRY_INTERVAL_MS,
    );
    // the timer alone does not keep the process running
    this.ipErasureRetryTimer.unref();
  }

  onModuleDestroy(): void {
    clearInterval(this.ipErasureRetryTimer);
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
    await this.clearIpOfUser(event.userId);
    return true;
  }

  /**
   * Clears the ip of every event of a user, in the transaction that deletes that user. The events
   * stay, with their user id.
   *
   * The transaction does not see the events that are stored while it runs. Their ips are cleared
   * by a second pass after the commit, `finishIpErasures`. That pass is stored here as pending,
   * in the same transaction: it commits with the deletion, so it is still owed when the process
   * dies right after the commit.
   */
  async eraseIpOfUser(userId: string, options: DbSessionOptions): Promise<void> {
    await this.pendingIpErasureDocument.updateOne(
      { _id: { $eq: userId } },
      {
        $setOnInsert: {
          _schemaVersion: PendingIpErasureSchemaVersion.v1_0_0,
          createdAt: new Date(),
        },
      },
      { upsert: true, session: options.session },
    );
    await this.clearIpOfUser(userId, options);
  }

  /**
   * The second pass of every pending ip erasure: clears the ips once more and then forgets the
   * erasure. An erasure is pending from the commit of its deletion on, and then the user is
   * gone, so every event stored later clears its own ip in `create`.
   *
   * A pass that fails leaves its erasure pending. Running a pass twice, or in two processes at
   * once, does no harm.
   */
  async finishIpErasures(): Promise<void> {
    const pending = await this.pendingIpErasureDocument.find({}, { _id: true }).lean();
    for (const { _id: userId } of pending) {
      await this.clearIpOfUser(userId);
      await this.pendingIpErasureDocument.deleteOne({ _id: { $eq: userId } });
    }
  }

  /** Nobody waits for this run: a failure is logged, and the next run tries again. */
  private async retryIpErasures(): Promise<void> {
    try {
      await this.finishIpErasures();
    } catch (error) {
      this.logger.error("Could not finish the pending ip erasures, the next run retries", error);
    }
  }

  private async clearIpOfUser(userId: string, options?: DbSessionOptions): Promise<void> {
    await this.traceabilityEventDocument.updateMany(
      { userId: { $eq: userId } },
      { $set: { ip: null } },
      // the event itself did not change: its updatedAt stays
      { session: options?.session, timestamps: false },
    );
  }
}
