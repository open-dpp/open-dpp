import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { UserOrIpThrottlerGuard } from "../../common/throttler/user-or-ip.throttler-guard";
import { LIGHT_MEANS_OF_TRANSPORT_TEMPLATE_IDS } from "../domain/definitions/light-means-of-transport";
import { firstPassportActions } from "./challenge-first-passport.test-helpers";
import {
  CHALLENGE_MODE_ON,
  createParticipantTestApp,
  type ParticipantTestApp,
} from "./challenge-participant.test-helpers";

/**
 * Startup can't check that the Template ids and paths of First Passport exist in the official
 * template files, which are fetched at runtime. This runs every Task against those files on GitHub.
 * It needs the network, so it runs only on request: `OPEN_DPP_TEST_REAL_TEMPLATES=1`.
 */
const RUNS_AGAINST_GITHUB = process.env.OPEN_DPP_TEST_REAL_TEMPLATES === "1";

/** A start imports every official file from GitHub, twice per test. */
const GITHUB_TIMEOUT_MS = 180_000;

describe.skipIf(!RUNS_AGAINST_GITHUB)(
  "Your first passport against the official template files",
  () => {
    let harness: ParticipantTestApp;
    let actions: ReturnType<typeof firstPassportActions>;

    beforeAll(async () => {
      harness = await createParticipantTestApp();
      actions = firstPassportActions(harness);
    });

    beforeEach(async () => {
      vi.spyOn(UserOrIpThrottlerGuard.prototype, "canActivate").mockResolvedValue(true);
      await harness.updateSettings(CHALLENGE_MODE_ON);
    });

    afterAll(async () => {
      await harness?.app.close();
    });

    it.each(LIGHT_MEANS_OF_TRANSPORT_TEMPLATE_IDS)(
      "completes every Task with a Passport from the Template with shell asset %s",
      async (globalAssetId) => {
        const { challengeSession, cookie } = await harness.startIn("first-passport");
        const organizationId = challengeSession.organizationId!;
        const stateOf = async (index: number) => (await harness.poll(cookie)).tasks[index].state;
        const skipRating = (taskId: string) => harness.rate(cookie, taskId, { outcome: "skipped" });

        const passport = await actions.createPassport(
          cookie,
          organizationId,
          await actions.templateIdOf(organizationId, globalAssetId),
        );
        expect(await stateOf(0)).toBe("awaiting-rating");
        await skipRating("passport");

        await actions.editBatteryData(cookie, organizationId, passport, {
          batteryModelIdentifier: "NR-E36-17",
          batteryMass: { gramKilogramValue: 2.9, gramKilogramUnit: "kg" },
        });
        expect(await stateOf(1)).toBe("awaiting-rating");
        await skipRating("model-and-mass");

        await actions.changeStatus(cookie, organizationId, passport, "Publish");
        expect(await stateOf(2)).toBe("awaiting-rating");
        await skipRating("visible-to-everyone");

        await harness.markDone(cookie, "customer-view");
        await skipRating("customer-view");

        await actions.reportDownload(cookie, await actions.permalinkIdOf(passport), "png");
        expect(await stateOf(4)).toBe("awaiting-rating");
        const last = await skipRating("label-code");

        expect(last.body).toMatchObject({ finished: true, end: { reason: "finished" } });
      },
      GITHUB_TIMEOUT_MS,
    );
  },
);
