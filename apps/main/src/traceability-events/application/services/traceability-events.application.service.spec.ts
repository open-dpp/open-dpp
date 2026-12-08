import type { TestingModule } from "@nestjs/testing";
import type { Model } from "mongoose";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Logger } from "@nestjs/common";
import { getModelToken, MongooseModule } from "@nestjs/mongoose";
import { Test } from "@nestjs/testing";
import { EnvModule, EnvService } from "@open-dpp/env";
import { generateMongoConfig } from "../../../database/config";
import { UsersRepository } from "../../../identity/users/infrastructure/adapters/users.repository";
import { TraceabilityEventType } from "../../domain/traceability-event-type.enum";
import { TraceabilityEventWrapper } from "../../domain/traceability-event-wrapper";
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
  IP_ERASURE_GRACE_PERIOD_MS,
  IP_ERASURE_RETRY_INTERVAL_MS,
  TraceabilityEventsApplicationService,
} from "./traceability-events.application.service";

describe("TraceabilityEventsApplicationService", () => {
  let module: TestingModule;
  let service: TraceabilityEventsApplicationService;
  let eventsRepository: TraceabilityEventsService;
  let dppEventModel: Model<TraceabilityEventDocument>;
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
            name: PendingIpErasureDocument.name,
            schema: PendingIpErasureSchema,
          },
        ]),
      ],
      providers: [
        TraceabilityEventsService,
        PendingIpErasuresRepository,
        TraceabilityEventsApplicationService,
        { provide: UsersRepository, useValue: usersRepository },
      ],
    }).compile();

    service = module.get(TraceabilityEventsApplicationService);
    eventsRepository = module.get(TraceabilityEventsService);
    dppEventModel = module.get<Model<TraceabilityEventDocument>>(
      getModelToken(TraceabilityEventDocument.name),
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
    vi.useRealTimers();
    await dppEventModel.deleteMany({});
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
    });

    it("clears no ip when the lookup of the user fails, and passes the failure on", async () => {
      const userId = randomUUID();
      await service.create(eventOf(userId, "203.0.113.8"));
      usersRepository.existsById.mockRejectedValue(new Error("The read failed"));

      await expect(service.create(eventOf(userId, "203.0.113.7"))).rejects.toThrow(
        "The read failed",
      );

      // the user may well exist: both events keep their ip, also when the erasures run later
      await service.finishIpErasures();
      expect(await dppEventModel.countDocuments({ userId, ip: { $ne: null } })).toBe(2);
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

    /** From now on no request that was authenticated before the deletion is running any more. */
    function endGracePeriod() {
      vi.setSystemTime(Date.now() + IP_ERASURE_GRACE_PERIOD_MS);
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

    it("clears after the commit the ip of an event the first pass did not see", async () => {
      const { missedEventId } = await erasureWithAnEventItDidNotSee();
      const other = await service.create(eventOf(randomUUID(), "203.0.113.8"));

      await service.finishIpErasures();

      expect(await ipOf(missedEventId)).toBeNull();
      expect(await ipOf(other.id)).toBe("203.0.113.8");
    });

    it("clears the ip of an event that is stored after that pass, although the lookup of its user failed", async () => {
      const userId = randomUUID();
      await service.eraseIpOfUser(userId, {});
      await service.finishIpErasures();
      // a request in flight stores its event only now, and cannot tell that its user is gone
      usersRepository.existsById.mockRejectedValueOnce(new Error("The read failed"));
      const event = eventOf(userId, "203.0.113.7");
      await expect(service.create(event)).rejects.toThrow("The read failed");
      expect(await ipOf(event.id)).toBe("203.0.113.7");

      await service.finishIpErasures();

      expect(await ipOf(event.id)).toBeNull();
    });

    it("keeps the erasure pending until its grace period is over", async () => {
      const before = Date.now();
      const userId = randomUUID();
      await service.eraseIpOfUser(userId, {});
      vi.setSystemTime(before + IP_ERASURE_GRACE_PERIOD_MS - 1);

      await service.finishIpErasures();

      expect(await pendingIpErasureModel.countDocuments({ _id: userId })).toBe(1);
    });

    it("forgets the erasure with the first pass after its grace period, which clears the ips once more", async () => {
      const { missedEventId } = await erasureWithAnEventItDidNotSee();
      endGracePeriod();

      await service.finishIpErasures();

      expect(await ipOf(missedEventId)).toBeNull();
      expect(await pendingIpErasureModel.countDocuments()).toBe(0);
    });

    it("keeps an erasure whose last pass failed, and forgets it with the next run", async () => {
      const { userId, missedEventId } = await erasureWithAnEventItDidNotSee();
      endGracePeriod();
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
      });

      it("runs on startup the pass of a process that died after the commit", async () => {
        const { missedEventId } = await erasureWithAnEventItDidNotSee();

        await service.onApplicationBootstrap();

        expect(await ipOf(missedEventId)).toBeNull();
      });

      it("starts up although a pass fails, logs it and tries again while the process runs", async () => {
        vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
        const logged = vi.spyOn(Logger.prototype, "error").mockImplementation(() => {});
        const { missedEventId } = await erasureWithAnEventItDidNotSee();
        failNextWriteOfEvents();

        await service.onApplicationBootstrap();

        expect(logged).toHaveBeenCalledTimes(1);
        expect(await ipOf(missedEventId)).toBe("203.0.113.7");
        vi.advanceTimersByTime(IP_ERASURE_RETRY_INTERVAL_MS);
        // the run the timer started is not awaited by anyone
        await vi.waitFor(
          async () => {
            expect(await ipOf(missedEventId)).toBeNull();
          },
          { timeout: 10_000 },
        );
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
