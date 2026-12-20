import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MongooseModule } from "@nestjs/mongoose";
import { Test, TestingModule } from "@nestjs/testing";
import { EnvModule, EnvService } from "@open-dpp/env";
import { ConflictError, NotFoundInDatabaseException } from "@open-dpp/exception";
import { generateMongoConfig } from "../../../database/config";
import { minutesAfterStart, startSessionOf } from "../../domain/challenge-session.test-helpers";
import { firstPassport } from "../../domain/definitions/first-passport";
import { ChallengeSessionDoc, ChallengeSessionSchema } from "../schemas/challenge-session.schema";
import { ChallengeSessionRepository } from "./challenge-session.repository";

const minutes = minutesAfterStart;

function startSession() {
  return startSessionOf(firstPassport, {
    participantName: "Mara L.",
    consentText: "Nordwerk GmbH records this session.",
  });
}

/** A Challenge Session that has every kind of entry, a bound User and Organization, and an end. */
function finishedSession() {
  return startSession()
    .withUserBound("user-1", minutes(1))
    .withOrganizationBound("org-1", minutes(1))
    .withTaskCompleted(firstPassport, "passport", { at: minutes(5), alreadyMet: false })
    .withRatingSent(firstPassport, "passport", { at: minutes(6), score: 4, comment: "Found it" })
    .withTaskGivenUp(firstPassport, "model-and-mass", minutes(12))
    .withTaskCompleted(firstPassport, "visible-to-everyone", { at: minutes(13), alreadyMet: true })
    .withTaskMarkedDone(firstPassport, "customer-view", minutes(15))
    .withRatingSkipped(firstPassport, "customer-view", minutes(16))
    .withDataCarrierDownloaded(
      { at: minutes(18), permalinkId: "permalink-1", format: "svg" },
      "org-1",
    )
    .withTaskCompleted(firstPassport, "label-code", { at: minutes(19), alreadyMet: false })
    .withRatingSent(firstPassport, "label-code", { at: minutes(20), score: 2 });
}

describe("ChallengeSessionRepository", () => {
  let module: TestingModule;
  let repository: ChallengeSessionRepository;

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
          { name: ChallengeSessionDoc.name, schema: ChallengeSessionSchema },
        ]),
      ],
      providers: [ChallengeSessionRepository],
    }).compile();

    repository = module.get(ChallengeSessionRepository);
  });

  afterAll(async () => {
    await module.close();
  });

  it("stores a new Challenge Session as revision 0 and reads back every field and entry", async () => {
    const session = finishedSession();

    const saved = await repository.save(session);
    const found = await repository.findOneById(session.id);

    expect(saved.revision).toBe(0);
    expect(found?.toPlain()).toEqual({ ...session.toPlain(), revision: 0 });
    expect(found?.end).toEqual({ at: minutes(20), reason: "finished" });
    expect(found?.progress(firstPassport).finished).toBe(true);
  });

  it("stores a Challenge Session that has no User, Organization or end yet", async () => {
    const session = startSession();

    await repository.save(session);
    const found = await repository.findOneById(session.id);

    expect(found?.toPlain()).toEqual({ ...session.toPlain(), revision: 0 });
  });

  it("counts the revision up with every save of the entries appended since", async () => {
    const saved = await repository.save(startSession());

    const resaved = await repository.save(
      saved.withTaskGivenUp(firstPassport, "passport", minutes(3)),
    );
    const found = await repository.findOneByIdOrFail(saved.id);

    expect(resaved.revision).toBe(1);
    expect(found.revision).toBe(1);
    expect(found.entries).toEqual([{ kind: "task-given-up", at: minutes(3), taskId: "passport" }]);
  });

  it("refuses to save over a change made since the Challenge Session was read", async () => {
    const saved = await repository.save(startSession());
    const firstTab = await repository.findOneByIdOrFail(saved.id);
    const secondTab = await repository.findOneByIdOrFail(saved.id);
    await repository.save(
      firstTab.withTaskCompleted(firstPassport, "passport", { at: minutes(2), alreadyMet: false }),
    );

    await expect(
      repository.save(secondTab.withTaskGivenUp(firstPassport, "passport", minutes(3))),
    ).rejects.toThrow(ConflictError);
    const found = await repository.findOneByIdOrFail(saved.id);
    expect(found.entries.map((entry) => entry.kind)).toEqual(["task-completed"]);
  });

  it("finds nothing for an unknown id", async () => {
    await expect(repository.findOneById("unknown")).resolves.toBeNull();
    await expect(repository.findOneByIdOrFail("unknown")).rejects.toThrow(
      NotFoundInDatabaseException,
    );
  });

  it("finds the Challenge Session a User is bound to, and nothing for any other User", async () => {
    const userId = `user-${randomUUID()}`;
    const bound = await repository.save(startSession().withUserBound(userId, minutes(1)));
    await repository.save(startSession());

    const found = await repository.findOneByUserId(userId);

    expect(found?.id).toBe(bound.id);
    await expect(repository.findOneByUserId(`user-${randomUUID()}`)).resolves.toBeNull();
  });
});
