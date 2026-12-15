import type { DbSessionOptions } from "../../../database/query-options";
import type { TraceabilityEvent } from "../../domain/traceability-event";
import type { TraceabilityEventWrapper } from "../../domain/traceability-event-wrapper";
import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from "@nestjs/common";
import { TransactionService } from "../../../database/transaction.service";
import { UsersRepository } from "../../../identity/users/infrastructure/adapters/users.repository";
import { PendingIpChecksRepository } from "../../infrastructure/pending-ip-checks.repository";
import { PendingIpErasuresRepository } from "../../infrastructure/pending-ip-erasures.repository";
import { TraceabilityEventsService } from "../../infrastructure/traceability-events.service";

/** How often a running process tries to finish the ip erasures and ip checks that are pending. */
export const IP_ERASURE_RETRY_INTERVAL_MS = 5 * 60_000;

/** How many events an ip erasure loads and writes in one step. */
export const IP_ERASURE_BATCH_SIZE = 500;

/**
 * Stores traceability events and keeps the ip of a deleted User out of them: an event keeps the
 * ip of its request only as long as its User exists.
 */
@Injectable()
export class TraceabilityEventsApplicationService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(TraceabilityEventsApplicationService.name);
  private ipErasureRetryTimer: NodeJS.Timeout | undefined;

  constructor(
    private readonly traceabilityEventsService: TraceabilityEventsService,
    private readonly pendingIpChecksRepository: PendingIpChecksRepository,
    private readonly pendingIpErasuresRepository: PendingIpErasuresRepository,
    private readonly usersRepository: UsersRepository,
    private readonly transactionService: TransactionService,
  ) {}

  /**
   * Finishes the pending ip erasures and ip checks without the request that owes them: once now,
   * for a process that died, and then every few minutes, for a pass or a lookup that failed.
   */
  async onApplicationBootstrap(): Promise<void> {
    await this.retryPendingIpWork();
    this.ipErasureRetryTimer = setInterval(
      () => void this.retryPendingIpWork(),
      IP_ERASURE_RETRY_INTERVAL_MS,
    );
    // the timer alone does not keep the process running
    this.ipErasureRetryTimer.unref();
  }

  onModuleDestroy(): void {
    clearInterval(this.ipErasureRetryTimer);
  }

  /**
   * Stores an event, without its ip when its User was deleted meanwhile: its request was
   * authenticated while the User existed. The User is looked up after the event is stored, never
   * before. That way either the deletion sees the event, or the event was stored after the
   * deletion's commit and finds no User here.
   *
   * The lookup is owed from the moment the event is stored: a pending ip check commits in one
   * transaction with the event and is removed after the lookup. When the lookup fails, or the
   * process dies before it, `finishIpChecks` looks the User up again, however much later.
   *
   * A lookup that fails is passed on and clears nothing: a failed query never counts as the
   * User being gone.
   */
  async create<T extends TraceabilityEvent>(
    event: TraceabilityEventWrapper<T>,
  ): Promise<TraceabilityEventWrapper<T>> {
    const userId = event.userId;
    if (!userId || !event.ip) {
      return this.traceabilityEventsService.create(event);
    }
    const stored = await this.transactionService.withTransaction(async (options) => {
      const created = await this.traceabilityEventsService.create(event, options);
      await this.pendingIpChecksRepository.add({ eventId: created.id, userId }, options);
      return created;
    });
    const userExists = await this.usersRepository.existsById(userId);
    const checked = userExists ? stored : stored.withoutIp();
    if (!userExists) {
      await this.traceabilityEventsService.updateAll([checked]);
    }
    await this.pendingIpChecksRepository.remove(stored.id);
    return checked;
  }

  /**
   * Finishes every ip check that `create` left pending: looks the User of the event up again and
   * clears the ips of their events when there is none. A User with several pending checks is
   * looked up once, and their events are swept once. The checks are removed only after a lookup
   * that succeeded, and only those that were loaded before it. If the User existed then, a later
   * deletion sees their events, which were stored before the lookup.
   *
   * A lookup or a sweep that fails leaves the checks of its User pending. Running this twice, in
   * two processes at once, or while `create` still works on an event, does no harm.
   */
  async finishIpChecks(): Promise<void> {
    const pendingChecks = await this.pendingIpChecksRepository.findAll();
    const checksByUserId = Map.groupBy(pendingChecks, (check) => check.userId);
    for (const [userId, checks] of checksByUserId) {
      if (!(await this.usersRepository.existsById(userId))) {
        await this.clearIpOfUser(userId);
      }
      await this.pendingIpChecksRepository.removeAll(checks.map((check) => check.eventId));
    }
  }

  /**
   * Clears the ip of every event of a User, in the transaction that deletes that User. The events
   * stay, with their user id.
   *
   * The transaction does not see the events that are stored while it runs. Their ips are cleared
   * by a second pass after the commit, `finishIpErasures`. That pass is stored here as pending,
   * in the same transaction: it commits with the deletion, so it is still owed when the process
   * dies right after the commit.
   */
  async eraseIpOfUser(userId: string, options: DbSessionOptions): Promise<void> {
    await this.pendingIpErasuresRepository.add(userId, options);
    await this.clearIpOfUser(userId, options);
  }

  /**
   * The second pass of every pending ip erasure: clears the ips once more and then forgets the
   * erasure. An erasure is pending from the commit of its deletion on, and then the User is
   * gone, so every event stored later loses its ip through its own ip check.
   *
   * A pass that fails leaves its erasure pending. Running a pass twice, or in two processes at
   * once, does no harm.
   */
  async finishIpErasures(): Promise<void> {
    for (const userId of await this.pendingIpErasuresRepository.findAllUserIds()) {
      await this.clearIpOfUser(userId);
      await this.pendingIpErasuresRepository.remove(userId);
    }
  }

  /** Nobody waits for this run: a failure is logged, and the next run tries again. */
  private async retryPendingIpWork(): Promise<void> {
    await this.logFailure("ip erasures", () => this.finishIpErasures());
    await this.logFailure("ip checks", () => this.finishIpChecks());
  }

  private async logFailure(pendingWork: string, finish: () => Promise<void>): Promise<void> {
    try {
      await finish();
    } catch (error) {
      this.logger.error(`Could not finish the pending ${pendingWork}, the next run retries`, error);
    }
  }

  /** Step by step, so that a User with many events needs neither much memory nor one huge write. */
  private async clearIpOfUser(
    userId: string,
    options?: DbSessionOptions,
    afterId?: string,
  ): Promise<void> {
    const events = await this.traceabilityEventsService.findWithIpByUserId(
      userId,
      { limit: IP_ERASURE_BATCH_SIZE, afterId },
      options,
    );
    const last = events.at(-1);
    if (!last) {
      return;
    }
    await this.traceabilityEventsService.updateAll(
      events.map((event) => event.withoutIp()),
      options,
    );
    await this.clearIpOfUser(userId, options, last.id);
  }
}
