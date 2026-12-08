import type { TestingModule } from "@nestjs/testing";
import type { Model } from "mongoose";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Logger } from "@nestjs/common";
import { getModelToken, MongooseModule } from "@nestjs/mongoose";
import { Test } from "@nestjs/testing";
import { EnvModule, EnvService } from "@open-dpp/env";
import { generateMongoConfig } from "../../../database/config";
import { TransactionService } from "../../../database/transaction.service";
import { UsersRepository } from "../../../identity/users/infrastructure/adapters/users.repository";
import { TraceabilityEventType } from "../../domain/traceability-event-type.enum";
import { TraceabilityEventWrapper } from "../../domain/traceability-event-wrapper";
import {
  PendingIpCheckDocument,
  PendingIpCheckSchema,
} from "../../infrastructure/pending-ip-check.document";
import { PendingIpChecksRepository } from "../../infrastructure/pending-ip-checks.repository";
import {
  PendingIpErasureDocument,
  PendingIpErasureSchema,
} from "../../infrastructure/pending-ip-erasure.document";
import { PendingIpErasuresRepository } from "../../infrastructure/pending-ip-erasures.repository";
import {
  DppEventSchema,
  TraceabilityEventDocument,
} from "../../infrastructure/traceability-event.document";
import { TraceabilityEventsService } from "../../infrastructure/traceability-events.service";
import {
  IP_ERASURE_BATCH_SIZE,
  IP_ERASURE_RETRY_INTERVAL_MS,
  TraceabilityEventsApplicationService,
} from "./traceability-events.application.service";

describe("TraceabilityEventsApplicationService", () => {
  let module: TestingModule;
  let service: TraceabilityEventsApplicationService;
  let eventsRepository: TraceabilityEventsService;
  let pendingIpChecksRepository: PendingIpChecksRepository;
  let pendingIpErasuresRepository: PendingIpErasuresRepository;
  let dppEventModel: Model<TraceabilityEventDocument>;
  let pendingIpCheckModel: Model<PendingIpCheckDocument>;
  let pendingIpErasureModel: Model<PendingIpErasureDocument>;
  // the users are another module's: every user exists, unless a test deletes theirs
  const usersRepository = { existsById: vi.fn<UsersRepository["existsById"]>() };

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [
        EnvModule.forRoot(),
        MongooseModule.forRootAsync({
          imports: [EnvModule],
          useFactory: (configService: EnvService) => ({
            ...generateMongoConfig(configService),
          }),
          inject: [EnvService],
        }),
        MongooseModule.forFeature([
          {
            name: TraceabilityEventDocument.name,
            schema: DppEventSchema,
          },
          {
            name: PendingIpCheckDocument.name,
            schema: PendingIpCheckSchema,
          },
          {
            name: PendingIpErasureDocument.name,
            schema: PendingIpErasureSchema,
          },
        ]),
      ],
      providers: [
        TransactionService,
        TraceabilityEventsService,
        PendingIpChecksRepository,
        PendingIpErasuresRepository,
        TraceabilityEventsApplicationService,
        { provide: UsersRepository, useValue: usersRepository },
      ],
    }).compile();

    service = module.get(TraceabilityEventsApplicationService);
    eventsRepository = module.get(TraceabilityEventsService);
    pendingIpChecksRepository = module.get(PendingIpChecksRepository);
    pendingIpErasuresRepository = module.get(PendingIpErasuresRepository);
    dppEventModel = module.get<Model<TraceabilityEventDocument>>(
      getModelToken(TraceabilityEventDocument.name),
    );
    pendingIpCheckModel = module.get<Model<PendingIpCheckDocument>>(
      getModelToken(PendingIpCheckDocument.name),
    );
    pendingIpErasureModel = module.get<Model<PendingIpErasureDocument>>(
      getModelToken(PendingIpErasureDocument.name),
    );
  });

  afterAll(async () => {
    await module?.close();
  });

  beforeEach(() => {
    usersRepository.existsById.mockReset().mockResolvedValue(true);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await dppEventModel.deleteMany({});
    await pendingIpCheckModel.deleteMany({});
    await pendingIpErasureModel.deleteMany({});
  });

  function eventOf(userId: string, ip: string | null) {
    return TraceabilityEventWrapper.create({
      userId,
      ip,
      itemId: randomUUID(),
      organizationId: randomUUID(),
      type: TraceabilityEventType.OPENEPCIS,
      data: { type: TraceabilityEventType.OPENEPCIS },
    });
  }

  function ipOf(eventId: string) {
    return dppEventModel
      .findById(eventId)
      .lean()
      .then((event) => event?.ip);
  }

  describe("create", () => {
    it("stores the event with its ip while its user exists", async () => {
      const userId = randomUUID();

      const result = await service.create(eventOf(userId, "203.0.113.7"));

      expect(result).toBeInstanceOf(TraceabilityEventWrapper);
      expect(result.ip).toBe("203.0.113.7");
      expect(await dppEventModel.findById(result.id).lean()).toEqual(
        expect.objectContaining({ userId, ip: "203.0.113.7" }),
      );
      expect(await pendingIpCheckModel.countDocuments()).toBe(0);
    });
  });

  describe("create for a user who was deleted meanwhile", () => {
    it("stores the event without its ip and keeps the user id", async () => {
      const userId = randomUUID();
      usersRepository.existsById.mockResolvedValue(false);

      const result = await service.create(eventOf(userId, "203.0.113.7"));

      expect(result.ip).toBeNull();
      expect(result.userId).toBe(userId);
      expect(await dppEventModel.findById(result.id).lean()).toEqual(
        expect.objectContaining({ userId, ip: null }),
      );
      expect(await pendingIpCheckModel.countDocuments()).toBe(0);
    });

    it("looks the user up only after the event is stored, so that it sees a deletion that ran meanwhile", async () => {
      const userId = randomUUID();
      let storedAtLookup: number | undefined;
      usersRepository.existsById.mockImplementation(async () => {
        storedAtLookup = await dppEventModel.countDocuments({ userId });
        return false;
      });

      await service.create(eventOf(userId, "203.0.113.7"));

      expect(storedAtLookup).toBe(1);
    });

    it("leaves the ips of the events of other users", async () => {
      const other = await service.create(eventOf(randomUUID(), "203.0.113.8"));
      usersRepository.existsById.mockResolvedValue(false);

      await service.create(eventOf(randomUUID(), "203.0.113.7"));

      expect(await ipOf(other.id)).toBe("203.0.113.8");
    });

    it("does not look the user up for an event without an ip", async () => {
      await service.create(eventOf(randomUUID(), null));

      expect(usersRepository.existsById).not.toHaveBeenCalled();
      expect(await pendingIpCheckModel.countDocuments()).toBe(0);
    });

    it("clears no ip when the lookup of the user fails, and passes the failure on", async () => {
      const userId = randomUUID();
      await service.create(eventOf(userId, "203.0.113.8"));
      usersRepository.existsById.mockRejectedValue(new Error("The read failed"));

      await expect(service.create(eventOf(userId, "203.0.113.7"))).rejects.toThrow(
        "The read failed",
      );

      // the user may well exist: both events keep their ip
      expect(await dppEventModel.countDocuments({ userId, ip: { $ne: null } })).toBe(2);
    });
  });

  describe("the ip check of an event that create could not finish", () => {
    /** An event that is stored with its ip, while nobody knows whether its user exists. */
    async function eventWithAnOwedCheck(userId: string = randomUUID()) {
      usersRepository.existsById.mockRejectedValueOnce(new Error("The read failed"));
      const event = eventOf(userId, "203.0.113.7");
      await expect(service.create(event)).rejects.toThrow("The read failed");
      return { userId, eventId: event.id };
    }

    it("is stored with the event, so that it is still owed when the lookup of the user fails", async () => {
      const { userId, eventId } = await eventWithAnOwedCheck();

      expect(await ipOf(eventId)).toBe("203.0.113.7");
      expect(await pendingIpCheckModel.find().lean()).toEqual([
        expect.objectContaining({ _id: eventId, userId, createdAt: expect.any(Date) }),
      ]);
    });

    it("stores no event without its check: a process that dies before the lookup leaves both or none", async () => {
      vi.spyOn(pendingIpChecksRepository, "add").mockRejectedValueOnce(
        new Error("The write failed"),
      );

      await expect(service.create(eventOf(randomUUID(), "203.0.113.7"))).rejects.toThrow(
        "The write failed",
      );

      expect(await dppEventModel.countDocuments()).toBe(0);
      expect(await pendingIpCheckModel.countDocuments()).toBe(0);
    });

    it("clears the ip when the user turns out to be deleted, however long ago the deletion finished", async () => {
      const userId = randomUUID();
      // the deletion is complete, its last pass included: nothing of it is pending any more
      await service.eraseIpOfUser(userId, {});
      await service.finishIpErasures();
      expect(await pendingIpErasureModel.countDocuments()).toBe(0);
      // a request in flight stores its event only now, and cannot tell that its user is gone
      const { eventId } = await eventWithAnOwedCheck(userId);
      const other = await service.create(eventOf(randomUUID(), "203.0.113.8"));
      usersRepository.existsById.mockResolvedValue(false);

      await service.finishIpChecks();

      expect(await ipOf(eventId)).toBeNull();
      expect(await ipOf(other.id)).toBe("203.0.113.8");
      expect(await pendingIpCheckModel.countDocuments()).toBe(0);
    });

    it("keeps the ip when the user turns out to exist", async () => {
      const { eventId } = await eventWithAnOwedCheck();

      await service.finishIpChecks();

      expect(await ipOf(eventId)).toBe("203.0.113.7");
      expect(await pendingIpCheckModel.countDocuments()).toBe(0);
    });

    it("keeps the ip and the check when the lookup fails again", async () => {
      const { eventId } = await eventWithAnOwedCheck();
      usersRepository.existsById.mockRejectedValueOnce(new Error("The read failed again"));

      await expect(service.finishIpChecks()).rejects.toThrow("The read failed again");

      expect(await ipOf(eventId)).toBe("203.0.113.7");
      expect(await pendingIpCheckModel.countDocuments({ _id: eventId })).toBe(1);
    });

    it("keeps the check when the ip cannot be cleared, and clears it with the next run", async () => {
      const { eventId } = await eventWithAnOwedCheck();
      usersRepository.existsById.mockResolvedValue(false);
      vi.spyOn(eventsRepository, "updateAll").mockRejectedValueOnce(new Error("The write failed"));

      await expect(service.finishIpChecks()).rejects.toThrow("The write failed");

      expect(await ipOf(eventId)).toBe("203.0.113.7");
      expect(await pendingIpCheckModel.countDocuments({ _id: eventId })).toBe(1);
      await service.finishIpChecks();
      expect(await ipOf(eventId)).toBeNull();
      expect(await pendingIpCheckModel.countDocuments()).toBe(0);
    });

    it("looks a user up and sweeps their events once, however many of their checks are pending", async () => {
      const userId = randomUUID();
      const first = await eventWithAnOwedCheck(userId);
      const second = await eventWithAnOwedCheck(userId);
      usersRepository.existsById.mockReset().mockResolvedValue(false);
      const eventsLoaded = vi.spyOn(eventsRepository, "findWithIpByUserId");

      await service.finishIpChecks();

      expect(usersRepository.existsById).toHaveBeenCalledTimes(1);
      // a sweep starts with the step that has no event to continue after
      const sweepsStarted = eventsLoaded.mock.calls.filter(
        ([, page]) => page.afterId === undefined,
      );
      expect(sweepsStarted).toHaveLength(1);
      expect(await ipOf(first.eventId)).toBeNull();
      expect(await ipOf(second.eventId)).toBeNull();
      expect(await pendingIpCheckModel.countDocuments()).toBe(0);
    });

    it("decides for each user by their own lookup", async () => {
      const deleted = await eventWithAnOwedCheck();
      const existing = await eventWithAnOwedCheck();
      usersRepository.existsById.mockImplementation(async (userId) => userId !== deleted.userId);

      await service.finishIpChecks();

      expect(await ipOf(deleted.eventId)).toBeNull();
      expect(await ipOf(existing.eventId)).toBe("203.0.113.7");
      expect(await pendingIpCheckModel.countDocuments()).toBe(0);
    });

    it("keeps every check of a user whose ips cannot be cleared, and finishes them with the next run", async () => {
      const userId = randomUUID();
      const first = await eventWithAnOwedCheck(userId);
      const second = await eventWithAnOwedCheck(userId);
      usersRepository.existsById.mockResolvedValue(false);
      vi.spyOn(eventsRepository, "updateAll").mockRejectedValueOnce(new Error("The write failed"));

      await expect(service.finishIpChecks()).rejects.toThrow("The write failed");

      expect(await pendingIpCheckModel.countDocuments({ userId })).toBe(2);
      await service.finishIpChecks();
      expect(await ipOf(first.eventId)).toBeNull();
      expect(await ipOf(second.eventId)).toBeNull();
      expect(await pendingIpCheckModel.countDocuments()).toBe(0);
    });

    it("keeps the check when create finds no user and cannot clear the ip, and clears it with the next run", async () => {
      usersRepository.existsById.mockResolvedValue(false);
      vi.spyOn(eventsRepository, "updateAll").mockRejectedValueOnce(new Error("The write failed"));
      const event = eventOf(randomUUID(), "203.0.113.7");

      await expect(service.create(event)).rejects.toThrow("The write failed");

      expect(await ipOf(event.id)).toBe("203.0.113.7");
      expect(await pendingIpCheckModel.countDocuments({ _id: event.id })).toBe(1);
      await service.finishIpChecks();
      expect(await ipOf(event.id)).toBeNull();
      expect(await pendingIpCheckModel.countDocuments()).toBe(0);
    });

    describe("without the request that stored the event", () => {
      afterEach(() => {
        service.onModuleDestroy();
        vi.useRealTimers();
      });

      it("is finished on startup", async () => {
        const { eventId } = await eventWithAnOwedCheck();
        usersRepository.existsById.mockResolvedValue(false);

        await service.onApplicationBootstrap();

        expect(await ipOf(eventId)).toBeNull();
        expect(await pendingIpCheckModel.countDocuments()).toBe(0);
      });

      it("is finished although the ip erasures fail, which is logged", async () => {
        const logged = vi.spyOn(Logger.prototype, "error").mockImplementation(() => {});
        const { eventId } = await eventWithAnOwedCheck();
        usersRepository.existsById.mockResolvedValue(false);
        vi.spyOn(pendingIpErasuresRepository, "findAllUserIds").mockRejectedValueOnce(
          new Error("The read failed"),
        );

        await service.onApplicationBootstrap();

        expect(logged).toHaveBeenCalledTimes(1);
        expect(await ipOf(eventId)).toBeNull();
      });

      it("is tried again while the process runs, and a failure is logged", async () => {
        vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
        const logged = vi.spyOn(Logger.prototype, "error").mockImplementation(() => {});
        const { eventId } = await eventWithAnOwedCheck();
        usersRepository.existsById
          .mockRejectedValueOnce(new Error("The read failed again"))
          .mockResolvedValue(false);

        await service.onApplicationBootstrap();

        expect(logged).toHaveBeenCalledTimes(1);
        expect(await ipOf(eventId)).toBe("203.0.113.7");
        vi.advanceTimersByTime(IP_ERASURE_RETRY_INTERVAL_MS);
        // the run the timer started is not awaited by anyone
        await vi.waitFor(
          async () => {
            expect(await ipOf(eventId)).toBeNull();
          },
          { timeout: 10_000 },
        );
      });
    });
  });

  describe("the ip erasure of a deleted user", () => {
    /**
     * The state right after the commit of a deletion: the erasure is stored, and one event still
     * has its ip, because it was stored while the deletion's transaction ran.
     */
    async function erasureWithAnEventItDidNotSee() {
      const userId = randomUUID();
      await service.eraseIpOfUser(userId, {});
      const missed = await service.create(eventOf(userId, "203.0.113.7"));
      return { userId, missedEventId: missed.id };
    }

    function failNextWriteOfEvents() {
      vi.spyOn(eventsRepository, "updateAll").mockRejectedValueOnce(new Error("The write failed"));
    }

    it("clears the ips of the user's events and stores the erasure that is left to finish", async () => {
      const userId = randomUUID();
      const own = await service.create(eventOf(userId, "203.0.113.7"));
      const other = await service.create(eventOf(randomUUID(), "203.0.113.8"));

      await service.eraseIpOfUser(userId, {});

      expect(await ipOf(own.id)).toBeNull();
      expect(await ipOf(other.id)).toBe("203.0.113.8");
      expect(await pendingIpErasureModel.find().lean()).toEqual([
        expect.objectContaining({ _id: userId, createdAt: expect.any(Date) }),
      ]);
    });

    it("changes nothing of an event but its ip", async () => {
      const userId = randomUUID();
      const own = await service.create(eventOf(userId, "203.0.113.7"));
      const before = await dppEventModel.findById(own.id).lean();

      await service.eraseIpOfUser(userId, {});

      expect(await dppEventModel.findById(own.id).lean()).toEqual({ ...before, ip: null });
    });

    it("clears the ips of more events than one step loads", async () => {
      const userId = randomUUID();
      const now = new Date();
      await dppEventModel.insertMany(
        Array.from({ length: IP_ERASURE_BATCH_SIZE + 1 }, () => ({
          _id: randomUUID(),
          createdAt: now,
          updatedAt: now,
          ip: "203.0.113.7",
          userId,
          type: TraceabilityEventType.OPENEPCIS,
          data: { type: TraceabilityEventType.OPENEPCIS },
        })),
      );

      await service.eraseIpOfUser(userId, {});

      expect(await dppEventModel.countDocuments({ userId, ip: { $ne: null } })).toBe(0);
      expect(await dppEventModel.countDocuments({ userId })).toBe(IP_ERASURE_BATCH_SIZE + 1);
    });

    it("stores an erasure that is pending already only once", async () => {
      const userId = randomUUID();

      await service.eraseIpOfUser(userId, {});
      await service.eraseIpOfUser(userId, {});

      expect(await pendingIpErasureModel.countDocuments({ _id: userId })).toBe(1);
    });

    it("finishes the erasure: clears the ip of an event the first pass did not see, and forgets the erasure", async () => {
      const { missedEventId } = await erasureWithAnEventItDidNotSee();
      const other = await service.create(eventOf(randomUUID(), "203.0.113.8"));

      await service.finishIpErasures();

      expect(await ipOf(missedEventId)).toBeNull();
      expect(await ipOf(other.id)).toBe("203.0.113.8");
      expect(await pendingIpErasureModel.countDocuments()).toBe(0);
    });

    it("keeps an erasure that could not be finished, and finishes it with the next run", async () => {
      const { userId, missedEventId } = await erasureWithAnEventItDidNotSee();
      failNextWriteOfEvents();

      await expect(service.finishIpErasures()).rejects.toThrow("The write failed");

      expect(await ipOf(missedEventId)).toBe("203.0.113.7");
      expect(await pendingIpErasureModel.countDocuments({ _id: userId })).toBe(1);
      await service.finishIpErasures();
      expect(await ipOf(missedEventId)).toBeNull();
      expect(await pendingIpErasureModel.countDocuments()).toBe(0);
    });

    describe("without the request that deleted the user", () => {
      afterEach(() => {
        service.onModuleDestroy();
        vi.useRealTimers();
      });

      it("finishes on startup the erasure of a process that died after the commit", async () => {
        const { missedEventId } = await erasureWithAnEventItDidNotSee();

        await service.onApplicationBootstrap();

        expect(await ipOf(missedEventId)).toBeNull();
        expect(await pendingIpErasureModel.countDocuments()).toBe(0);
      });

      it("starts up although an erasure cannot be finished, logs it and tries again while the process runs", async () => {
        vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
        const logged = vi.spyOn(Logger.prototype, "error").mockImplementation(() => {});
        const { userId, missedEventId } = await erasureWithAnEventItDidNotSee();
        failNextWriteOfEvents();

        await service.onApplicationBootstrap();

        expect(logged).toHaveBeenCalledTimes(1);
        expect(await pendingIpErasureModel.countDocuments({ _id: userId })).toBe(1);
        vi.advanceTimersByTime(IP_ERASURE_RETRY_INTERVAL_MS);
        // the run the timer started is not awaited by anyone
        await vi.waitFor(
          async () => {
            expect(await pendingIpErasureModel.countDocuments()).toBe(0);
          },
          { timeout: 10_000 },
        );
        expect(await ipOf(missedEventId)).toBeNull();
      });

      it("stops trying when the module is closed", async () => {
        vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
        await service.onApplicationBootstrap();

        service.onModuleDestroy();

        expect(vi.getTimerCount()).toBe(0);
      });
    });
  });
});
