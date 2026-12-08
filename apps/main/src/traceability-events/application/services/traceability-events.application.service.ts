import type { DbSessionOptions } from "../../../database/query-options";
import type { TraceabilityEvent } from "../../domain/traceability-event";
import type { TraceabilityEventWrapper } from "../../domain/traceability-event-wrapper";
import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from "@nestjs/common";
import { UsersRepository } from "../../../identity/users/infrastructure/adapters/users.repository";
import { PendingIpErasuresRepository } from "../../infrastructure/pending-ip-erasures.repository";
import { TraceabilityEventsService } from "../../infrastructure/traceability-events.service";

/** How often a running process runs a pass of the ip erasures that are still pending. */
export const IP_ERASURE_RETRY_INTERVAL_MS = 5 * 60_000;

/**
 * How long the ip erasure of a deleted User stays pending. Until then every pass clears the ips
 * of their events again, for an event that a request already in flight stored meanwhile. This
 * assumes that no request that was authenticated before a deletion runs longer: it is not
 * enforced anywhere.
 */
export const IP_ERASURE_GRACE_PERIOD_MS = 60 * 60_000;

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
    private readonly pendingIpErasuresRepository: PendingIpErasuresRepository,
    private readonly usersRepository: UsersRepository,
  ) {}

  /**
   * Runs the passes of the pending ip erasures without the request of a deletion: once now, for a
   * process that died after the commit of a deletion, and then every few minutes, for a pass that
   * failed and for an event that was stored after the last pass.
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

  /**
   * Stores an event, without its ip when its User was deleted meanwhile: its request was
   * authenticated while the User existed. The User is looked up after the event is stored, never
   * before. That way either the deletion sees the event, or the event was stored after the
   * deletion's commit and finds no User here.
   *
   * A lookup that fails is passed on and clears nothing: a failed query never counts as the
   * User being gone. If the User is gone, their ip erasure is still pending, and its next pass
   * clears the ip of this event. The same holds for a process that dies before the lookup.
   */
  async create<T extends TraceabilityEvent>(
    event: TraceabilityEventWrapper<T>,
  ): Promise<TraceabilityEventWrapper<T>> {
    const stored = await this.traceabilityEventsService.create(event);
    if (!stored.userId || !stored.ip) {
      return stored;
    }
    if (await this.usersRepository.existsById(stored.userId)) {
      return stored;
    }
    const withoutIp = stored.withoutIp();
    await this.traceabilityEventsService.updateAll([withoutIp]);
    return withoutIp;
  }

  /**
   * Clears the ip of every event of a User, in the transaction that deletes that User. The events
   * stay, with their user id.
   *
   * The transaction does not see the events that are stored while it runs. Their ips are cleared
   * by the passes after the commit, `finishIpErasures`. The erasure is stored here as pending,
   * in the same transaction: it commits with the deletion, so the passes are still owed when the
   * process dies right after the commit.
   */
  async eraseIpOfUser(userId: string, options: DbSessionOptions): Promise<void> {
    await this.pendingIpErasuresRepository.add(userId, options);
    await this.clearIpOfUser(userId, options);
  }

  /**
   * A pass of every pending ip erasure: clears the ips of the User's events once more. An erasure
   * is pending from the commit of its deletion on, and then the User is gone, so an event stored
   * later comes without its ip from `create`.
   *
   * An erasure is not forgotten after its first pass, because `create` can fail between storing
   * an event and looking its User up. It is forgotten by the first pass that starts after its
   * grace period: every event stored before that pass is cleared by it.
   *
   * A pass that fails leaves its erasure pending. Running a pass twice, or in two processes at
   * once, does no harm.
   */
  async finishIpErasures(): Promise<void> {
    // fixed before any ip is cleared: an erasure that is forgotten below got a pass after its end
    const startedAt = Date.now();
    for (const { userId, createdAt } of await this.pendingIpErasuresRepository.findAll()) {
      await this.clearIpOfUser(userId);
      if (createdAt.getTime() + IP_ERASURE_GRACE_PERIOD_MS <= startedAt) {
        await this.pendingIpErasuresRepository.remove(userId);
      }
    }
  }

  /** Nobody waits for this run: a failure is logged, and the next run tries again. */
  private async retryIpErasures(): Promise<void> {
    try {
      await this.finishIpErasures();
    } catch (error) {
      this.logger.error("A pass of the pending ip erasures failed, the next run retries", error);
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
