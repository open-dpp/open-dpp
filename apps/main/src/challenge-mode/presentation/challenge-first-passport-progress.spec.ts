import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Logger } from "@nestjs/common";
import { EnvironmentService } from "../../aas/presentation/environment.service";
import { UserOrIpThrottlerGuard } from "../../common/throttler/user-or-ip.throttler-guard";
import { Passport } from "../../passports/domain/passport";
import { PassportRepository } from "../../passports/infrastructure/passport.repository";
import { TemplateRepository } from "../../templates/infrastructure/template.repository";
import { ChallengeFactsReader } from "../application/services/challenge-facts.reader";
import { API_PATH } from "../../identity/auth/infrastructure/oauth-provider/auth.test.context";
import { ORGANIZATION_ID_HEADER } from "../../identity/auth/presentation/decorators/organization-id.decorator";
import { firstPassportActions } from "./challenge-first-passport.test-helpers";
import { FakeOfficialTemplates } from "./challenge-mode.test-helpers";
import {
  CHALLENGE_MODE_ON,
  createParticipantTestApp,
  type ParticipantTestApp,
} from "./challenge-participant.test-helpers";

const TEMPLATES_PATH = `${API_PATH}/templates`;

const RIGHT_BATTERY_DATA = {
  batteryModelIdentifier: "NR-E36-17",
  batteryMass: { gramKilogramValue: 2.9, gramKilogramUnit: "kg" },
};

describe("A Participant's Tasks in Your first passport", () => {
  let harness: ParticipantTestApp;
  let actions: ReturnType<typeof firstPassportActions>;
  const officialTemplates = new FakeOfficialTemplates();

  beforeAll(async () => {
    harness = await createParticipantTestApp(officialTemplates);
    actions = firstPassportActions(harness);
  });

  beforeEach(async () => {
    vi.spyOn(UserOrIpThrottlerGuard.prototype, "canActivate").mockResolvedValue(true);
    officialTemplates.serveLightMeansOfTransport();
    await harness.updateSettings(CHALLENGE_MODE_ON);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await harness.app.close();
  });

  function skipRating(cookie: string, taskId: string) {
    return harness.rate(cookie, taskId, { outcome: "skipped" });
  }

  async function startFirstPassport() {
    const started = await harness.startIn("first-passport");
    return { ...started, organizationId: started.challengeSession.organizationId! };
  }

  /** A First Passport session whose first Task waits for its rating. */
  async function startWithFirstTaskCompleted() {
    const started = await startFirstPassport();
    const passport = await actions.createPassport(
      started.cookie,
      started.organizationId,
      await actions.batteryTemplateIdOf(started.organizationId),
    );
    expect((await harness.poll(started.cookie)).tasks[0].state).toBe("awaiting-rating");
    return { ...started, passport };
  }

  /** At Task 3, with the Passport of Tasks 1 and 2 still a draft. */
  async function startAtTask3() {
    const started = await startWithFirstTaskCompleted();
    await skipRating(started.cookie, "passport");
    await actions.editBatteryData(
      started.cookie,
      started.organizationId,
      started.passport,
      RIGHT_BATTERY_DATA,
    );
    expect((await harness.poll(started.cookie)).tasks[1].state).toBe("awaiting-rating");
    await skipRating(started.cookie, "model-and-mass");
    return started;
  }

  /** At Task 4, with a published Passport. */
  async function startAtTask4() {
    const started = await startAtTask3();
    await actions.changeStatus(started.cookie, started.organizationId, started.passport, "Publish");
    expect((await harness.poll(started.cookie)).tasks[2].state).toBe("awaiting-rating");
    await skipRating(started.cookie, "visible-to-everyone");
    return started;
  }

  async function startAtTask5() {
    const started = await startAtTask4();
    await harness.markDone(started.cookie, "customer-view");
    await skipRating(started.cookie, "customer-view");
    return started;
  }

  it("shows the first Task of a new session, and nothing of the hidden ones", async () => {
    const { cookie } = await startFirstPassport();

    const progress = await harness.poll(cookie);

    expect(progress).toMatchObject({
      challengeId: "first-passport",
      title: { en: "Your first passport", de: "Ihr erster Produktpass" },
      taskCount: 5,
      end: null,
      finished: false,
      tasks: [
        {
          id: "passport",
          state: "active",
          completesBy: "condition",
          goal: { en: "Start a passport for Nordrad's new e-bike battery." },
        },
      ],
    });
    expect(JSON.stringify(progress)).not.toContain("NR-E36-17");
  });

  describe("Task 1: a Passport from the battery Template", () => {
    it("completes once a Passport from the battery Template exists", async () => {
      const { cookie, organizationId } = await startFirstPassport();

      await actions.createPassport(
        cookie,
        organizationId,
        await actions.batteryTemplateIdOf(organizationId),
      );

      expect((await harness.poll(cookie)).tasks).toEqual([
        expect.objectContaining({ id: "passport", state: "awaiting-rating" }),
      ]);
    });

    it("counts a Passport made from a duplicate of the battery Template", async () => {
      const { cookie, organizationId } = await startFirstPassport();
      const duplicate = await harness
        .server()
        .post(`${TEMPLATES_PATH}/${await actions.batteryTemplateIdOf(organizationId)}/copy`)
        .set("Cookie", cookie)
        .set(ORGANIZATION_ID_HEADER, organizationId);
      expect(duplicate.status).toBe(201);

      await actions.createPassport(cookie, organizationId, duplicate.body.id);

      expect((await harness.poll(cookie)).tasks[0]).toMatchObject({ state: "awaiting-rating" });
    });

    it("writes a completion once when the polls of several tabs see it at the same time", async () => {
      const { challengeSession, cookie, organizationId } = await startFirstPassport();
      await actions.createPassport(
        cookie,
        organizationId,
        await actions.batteryTemplateIdOf(organizationId),
      );

      const answers = await Promise.all([1, 2, 3, 4].map(() => harness.poll(cookie)));

      const stored = await harness.sessions.findOneByIdOrFail(challengeSession.id);
      expect(stored.entries.filter((entry) => entry.kind === "task-completed")).toHaveLength(1);
      expect(answers.map((answer) => answer.tasks[0].state)).toEqual(
        Array(4).fill("awaiting-rating"),
      );
    });

    it("does not count a Passport from another Template", async () => {
      const { cookie, organizationId } = await startFirstPassport();

      await actions.createPassport(
        cookie,
        organizationId,
        await actions.templateIdOf(organizationId, "urn:example:textile"),
      );

      expect((await harness.poll(cookie)).tasks[0]).toMatchObject({ state: "active" });
    });

    it("does not count a Passport made before the start finished preparing", async () => {
      const { challengeSession, cookie, organizationId } = await startFirstPassport();
      const templates = harness.moduleRef.get(TemplateRepository, { strict: false });
      const template = await templates.findOneOrFail(
        await actions.batteryTemplateIdOf(organizationId),
      );
      await harness.moduleRef.get(PassportRepository, { strict: false }).save(
        Passport.create({
          organizationId,
          templateId: template.id,
          environment: await harness.moduleRef
            .get(EnvironmentService, { strict: false })
            .copyEnvironment(template.environment),
          createdAt: new Date(challengeSession.preparedAt!.getTime() - 1),
        }),
      );

      expect((await harness.poll(cookie)).tasks[0]).toMatchObject({ state: "active" });
    });
  });

  describe("Task 2: model NR-E36-17 and 2.9 kg", () => {
    it("completes once a counting Passport holds both, in either unit", async () => {
      const { cookie, organizationId, passport } = await startWithFirstTaskCompleted();
      await skipRating(cookie, "passport");

      await actions.editBatteryData(cookie, organizationId, passport, {
        batteryModelIdentifier: " nr-e36-17",
        batteryMass: { gramKilogramValue: 2900, gramKilogramUnit: "g" },
      });

      expect((await harness.poll(cookie)).tasks[1]).toMatchObject({
        id: "model-and-mass",
        state: "awaiting-rating",
      });
    });

    it("stays active while only the model is right", async () => {
      const { cookie, organizationId, passport } = await startWithFirstTaskCompleted();
      await skipRating(cookie, "passport");

      // "2.9" typed in German, where the point separates thousands
      await actions.editBatteryData(cookie, organizationId, passport, {
        batteryModelIdentifier: "NR-E36-17",
        batteryMass: { gramKilogramValue: 29, gramKilogramUnit: "kg" },
      });

      expect((await harness.poll(cookie)).tasks[1]).toMatchObject({ state: "active" });
    });

    it("stays completed when the model is edited again", async () => {
      const { cookie, organizationId, passport } = await startAtTask3();

      await actions.editBatteryData(cookie, organizationId, passport, {
        batteryModelIdentifier: "VB-E36-14",
      });

      expect((await harness.poll(cookie)).tasks[1]).toMatchObject({ state: "done" });
    });
  });

  describe("Task 3: visible to everyone", () => {
    it("stays active while the Passport is a draft", async () => {
      const { cookie } = await startAtTask3();

      expect((await harness.poll(cookie)).tasks[2]).toMatchObject({
        id: "visible-to-everyone",
        state: "active",
      });
    });

    it.each([[["Publish"] as const], [["Publish", "Archive"] as const]])(
      "completes once a counting Passport is published or archived: %j",
      async (methods) => {
        const { cookie, organizationId, passport } = await startAtTask3();

        for (const method of methods) {
          await actions.changeStatus(cookie, organizationId, passport, method);
        }

        expect((await harness.poll(cookie)).tasks[2]).toMatchObject({ state: "awaiting-rating" });
      },
    );
  });

  describe("Task 4: as a customer sees it", () => {
    it("completes when the Participant says they've done it", async () => {
      const { cookie } = await startAtTask4();

      const response = await harness.markDone(cookie, "customer-view");

      expect(response.status).toBe(200);
      expect(response.body.tasks[3]).toMatchObject({
        id: "customer-view",
        completesBy: "participant",
        state: "awaiting-rating",
      });
    });

    it("does not complete by itself", async () => {
      const { cookie } = await startAtTask4();

      expect((await harness.poll(cookie)).tasks[3]).toMatchObject({ state: "active" });
    });

    it("takes I've done this once: a repeated call is a conflict", async () => {
      const { cookie } = await startAtTask4();
      await harness.markDone(cookie, "customer-view");

      expect((await harness.markDone(cookie, "customer-view")).status).toBe(409);
    });
  });

  describe("Task 5: the label's code file", () => {
    it("completes once a Data Carrier of a counting Passport is downloaded", async () => {
      const { cookie, passport } = await startAtTask5();

      const reported = await actions.reportDownload(
        cookie,
        await actions.permalinkIdOf(passport),
        "svg",
      );

      expect(reported.status).toBe(204);
      expect((await harness.poll(cookie)).tasks[4]).toMatchObject({
        id: "label-code",
        state: "awaiting-rating",
      });
    });

    it("counts a download made before it came up as already met", async () => {
      const { cookie, passport } = await startAtTask4();
      await actions.reportDownload(cookie, await actions.permalinkIdOf(passport), "png");
      await harness.markDone(cookie, "customer-view");

      const response = await skipRating(cookie, "customer-view");

      expect(response.body.tasks[4]).toMatchObject({ state: "done", alreadyMet: true });
      expect(response.body).toMatchObject({ finished: true, end: { reason: "finished" } });
    });

    it("does not count a download reported while it is active as already met", async () => {
      const { cookie, passport } = await startAtTask5();
      await actions.reportDownload(cookie, await actions.permalinkIdOf(passport), "png");

      expect((await harness.poll(cookie)).tasks[4]).toMatchObject({ state: "awaiting-rating" });
    });

    it("refuses a report about a Permalink outside the session's Organization", async () => {
      const { cookie } = await startAtTask5();
      const other = await startWithFirstTaskCompleted();

      const reported = await actions.reportDownload(
        cookie,
        await actions.permalinkIdOf(other.passport),
        "svg",
      );

      expect(reported.status).toBe(404);
      expect((await harness.poll(cookie)).tasks[4]).toMatchObject({ state: "active" });
    });
  });

  it("only ever appends outcomes, of every kind", async () => {
    const { challengeSession, cookie, organizationId, passport } =
      await startWithFirstTaskCompleted();
    const entriesNow = async () =>
      (await harness.sessions.findOneByIdOrFail(challengeSession.id)).entries;
    const snapshots = [await entriesNow()];
    const steps = [
      () => actions.editBatteryData(cookie, organizationId, passport, RIGHT_BATTERY_DATA),
      () => harness.rate(cookie, "passport", { outcome: "sent", score: 4 }),
      async () => actions.reportDownload(cookie, await actions.permalinkIdOf(passport), "svg"),
      () => actions.changeStatus(cookie, organizationId, passport, "Publish"),
      () => harness.poll(cookie),
      () => skipRating(cookie, "visible-to-everyone"),
      () => harness.markDone(cookie, "customer-view"),
      () => skipRating(cookie, "customer-view"),
    ];

    for (const step of steps) {
      await step();
      snapshots.push(await entriesNow());
    }

    snapshots.slice(1).forEach((later, index) => {
      const earlier = snapshots[index];
      expect(later.slice(0, earlier.length)).toEqual(earlier);
    });
    expect(new Set(snapshots.at(-1)!.map((entry) => entry.kind))).toEqual(
      new Set([
        "user-bound",
        "organization-bound",
        "task-completed",
        "rating-sent",
        "data-carrier-downloaded",
        "rating-skipped",
        "task-marked-done",
      ]),
    );
  });

  it("takes at most 30 reports a minute from one Participant", async () => {
    vi.restoreAllMocks();
    const { cookie, passport } = await startWithFirstTaskCompleted();
    const permalinkId = await actions.permalinkIdOf(passport);
    const statuses: number[] = [];

    for (let report = 0; report < 31; report += 1) {
      statuses.push((await actions.reportDownload(cookie, permalinkId, "png")).status);
    }

    expect(statuses.slice(0, 30)).toEqual(Array(30).fill(204));
    expect(statuses[30]).toBe(429);
  });

  describe("the rating", () => {
    it("records the score and comment of the completed Task, then shows the next goal", async () => {
      const { cookie } = await startWithFirstTaskCompleted();

      const response = await harness.rate(cookie, "passport", {
        outcome: "sent",
        score: 4,
        comment: "  Found it in the list.  ",
      });

      expect(response.status).toBe(200);
      expect(response.body.tasks).toEqual([
        expect.objectContaining({
          id: "passport",
          state: "done",
          alreadyMet: false,
          rating: { score: 4, comment: "Found it in the list." },
        }),
        expect.objectContaining({ id: "model-and-mass", state: "active" }),
      ]);
    });

    it("can be skipped", async () => {
      const { cookie } = await startWithFirstTaskCompleted();

      const response = await skipRating(cookie, "passport");

      expect(response.status).toBe(200);
      expect(response.body.tasks).toEqual([
        expect.objectContaining({ id: "passport", state: "done", rating: null }),
        expect.objectContaining({ id: "model-and-mass", state: "active" }),
      ]);
    });

    it("is taken once: a repeated rating is a conflict that changes nothing", async () => {
      const { cookie } = await startWithFirstTaskCompleted();
      await harness.rate(cookie, "passport", { outcome: "sent", score: 2 });

      const repeated = await harness.rate(cookie, "passport", { outcome: "sent", score: 5 });

      expect(repeated.status).toBe(409);
      expect((await harness.poll(cookie)).tasks[0]).toMatchObject({
        rating: { score: 2, comment: null },
      });
    });

    it("needs a score or a comment", async () => {
      const { cookie } = await startWithFirstTaskCompleted();

      const response = await harness.rate(cookie, "passport", { outcome: "sent", comment: "   " });

      expect(response.status).toBe(400);
    });

    it("is refused for the active Task, which has no rating to give yet", async () => {
      const { cookie } = await startFirstPassport();

      expect((await skipRating(cookie, "passport")).status).toBe(409);
    });
  });

  describe("a goal already met when its Task comes up", () => {
    it("completes the Task at once, without a rating, when the outcome before it brings it up", async () => {
      const { cookie, organizationId, passport } = await startWithFirstTaskCompleted();
      await actions.editBatteryData(cookie, organizationId, passport, RIGHT_BATTERY_DATA);

      const response = await harness.rate(cookie, "passport", { outcome: "sent", score: 5 });

      expect(response.body.tasks).toEqual([
        expect.objectContaining({ id: "passport", state: "done", alreadyMet: false }),
        expect.objectContaining({
          id: "model-and-mass",
          state: "done",
          alreadyMet: true,
          rating: null,
        }),
        expect.objectContaining({ id: "visible-to-everyone", state: "active" }),
      ]);
    });

    it("keeps the outcome when a check fails, logs it, and leaves the next Task to the poll", async () => {
      const { cookie } = await startWithFirstTaskCompleted();
      vi.spyOn(ChallengeFactsReader.prototype, "conditionFactsFor").mockRejectedValue(
        new Error("database unreachable"),
      );
      const logged = vi.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);

      const response = await skipRating(cookie, "passport");

      expect(response.status).toBe(200);
      expect(response.body.tasks).toEqual([
        expect.objectContaining({ id: "passport", state: "done" }),
        expect.objectContaining({ id: "model-and-mass", state: "active" }),
      ]);
      expect(logged).toHaveBeenCalledWith(
        expect.stringContaining("Could not check whether a passport-values goal was already met"),
        expect.any(Error),
      );
    });
  });

  describe("I've done this and giving up", () => {
    it("refuses I've done this on a Task that completes by itself", async () => {
      const { cookie } = await startFirstPassport();

      expect((await harness.markDone(cookie, "passport")).status).toBe(400);
    });

    it("ends the active Task on giving up, without a rating, and brings up the next", async () => {
      const { cookie } = await startFirstPassport();

      const response = await harness.giveUp(cookie, "passport");

      expect(response.status).toBe(200);
      expect(response.body.tasks).toEqual([
        expect.objectContaining({ id: "passport", state: "given-up" }),
        expect.objectContaining({ id: "model-and-mass", state: "active" }),
      ]);
    });

    it("refuses to give up a Task that has ended, and one still hidden", async () => {
      const { cookie } = await startWithFirstTaskCompleted();

      expect((await harness.giveUp(cookie, "passport")).status).toBe(409);
      expect((await harness.giveUp(cookie, "model-and-mass")).status).toBe(409);
    });

    it("refuses to give up a Task the Challenge doesn't have", async () => {
      const { cookie } = await startFirstPassport();

      expect((await harness.giveUp(cookie, "no-such-task")).status).toBe(400);
    });
  });
});
