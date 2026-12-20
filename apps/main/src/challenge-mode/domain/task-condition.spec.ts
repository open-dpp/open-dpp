import { describe, expect, it } from "vitest";
import type { TaskCondition } from "./challenge";
import type { ChallengeSession } from "./challenge-session";
import { minutesAfterStart, startSessionOf } from "./challenge-session.test-helpers";
import { firstPassport } from "./definitions/first-passport";
import { LIGHT_MEANS_OF_TRANSPORT_TEMPLATE_IDS } from "./definitions/light-means-of-transport";
import { onboarding } from "./definitions/onboarding";
import {
  type ConditionFacts,
  isConditionMet,
  NO_FACTS,
  type PassportFacts,
} from "./task-condition";

const [BATTERY_ASSET_ID] = LIGHT_MEANS_OF_TRANSPORT_TEMPLATE_IDS;
const PREPARED_AT = minutesAfterStart(1);

/** A First Passport session prepared in Organization "org-1" one minute after its start. */
function preparedSession(): ChallengeSession {
  return startSessionOf(firstPassport)
    .withUserBound("user-1", minutesAfterStart(0))
    .withOrganizationBound("org-1", minutesAfterStart(0))
    .withPrepared(PREPARED_AT);
}

/** A counting Passport: of the session's Organization, from the battery Template, made after preparation. */
function passport(overrides: Partial<PassportFacts> = {}): PassportFacts {
  return {
    id: "passport-1",
    organizationId: "org-1",
    templateId: "template-1",
    createdAt: minutesAfterStart(5),
    shellAssetIds: [BATTERY_ASSET_ID],
    status: "Draft",
    read: () => null,
    ...overrides,
  };
}

function withPassports(...passports: PassportFacts[]): ConditionFacts {
  return { ...NO_FACTS, passports };
}

/** The condition of a Task of a Challenge definition, by Task id. */
function conditionOf(tasks: typeof firstPassport.tasks, taskId: string): TaskCondition {
  const completion = tasks.find((task) => task.id === taskId)?.completion;
  if (completion?.by !== "condition") {
    throw new Error(`Task ${taskId} has no condition`);
  }
  return completion.condition;
}

const created = conditionOf(firstPassport.tasks, "passport");
const modelAndMass = conditionOf(firstPassport.tasks, "model-and-mass");
const published = conditionOf(firstPassport.tasks, "visible-to-everyone");
const downloaded = conditionOf(firstPassport.tasks, "label-code");

describe("isConditionMet", () => {
  describe("Getting started", () => {
    const userBound = conditionOf(onboarding.tasks, "own-access");
    const emailVerified = conditionOf(onboarding.tasks, "email-proof");
    const organizationBound = conditionOf(onboarding.tasks, "organization");
    const started = startSessionOf(onboarding);
    const withUser = started.withUserBound("user-1", minutesAfterStart(2));

    it("needs the bound User for the first Task", () => {
      expect(isConditionMet(userBound, started, NO_FACTS)).toBe(false);
      expect(isConditionMet(userBound, withUser, NO_FACTS)).toBe(true);
    });

    it("needs the bound User's verified email address for the second", () => {
      const verified = { ...NO_FACTS, emailVerified: true };

      expect(isConditionMet(emailVerified, withUser, NO_FACTS)).toBe(false);
      expect(isConditionMet(emailVerified, withUser, verified)).toBe(true);
      // Without a bound User, for example after the first Task was given up
      expect(isConditionMet(emailVerified, started, verified)).toBe(false);
    });

    it("needs the bound Organization for the third", () => {
      const withOrganization = withUser.withOrganizationBound("org-1", minutesAfterStart(3));

      expect(isConditionMet(organizationBound, withUser, NO_FACTS)).toBe(false);
      expect(isConditionMet(organizationBound, withOrganization, NO_FACTS)).toBe(true);
    });
  });

  describe("which Passports count", () => {
    it("counts a Passport of the session's Organization, from the Template, made after preparation", () => {
      expect(isConditionMet(created, preparedSession(), withPassports(passport()))).toBe(true);
    });

    it("counts a Passport made at the very moment preparation finished", () => {
      const facts = withPassports(passport({ createdAt: PREPARED_AT }));

      expect(isConditionMet(created, preparedSession(), facts)).toBe(true);
    });

    it.each<[string, Partial<PassportFacts>]>([
      ["of another Organization", { organizationId: "org-2" }],
      ["made without a Template", { templateId: null }],
      ["made before preparation finished", { createdAt: new Date(PREPARED_AT.getTime() - 1) }],
      ["from another Template", { shellAssetIds: ["urn:example:textile"] }],
      ["whose shell carries no asset id", { shellAssetIds: [] }],
    ])("does not count a Passport %s", (_, overrides) => {
      const facts = withPassports(passport(overrides));

      expect(isConditionMet(created, preparedSession(), facts)).toBe(false);
    });

    it("counts nothing before the start has prepared the session", () => {
      const unprepared = startSessionOf(firstPassport).withOrganizationBound(
        "org-1",
        minutesAfterStart(0),
      );

      expect(isConditionMet(created, unprepared, withPassports(passport()))).toBe(false);
    });
  });

  describe("the values", () => {
    const rightValues: Record<string, string> = {
      "identifiersAndProductData.batteryModelIdentifier": "NR-E36-17",
      "identifiersAndProductData.batteryMass.gramKilogramValue": "2.9",
      "identifiersAndProductData.batteryMass.gramKilogramUnit": "kg",
    };
    const reading =
      (values: Record<string, string>) =>
      (path: readonly string[]): string | null =>
        values[path.join(".")] ?? null;

    it("are met when one counting Passport holds every value", () => {
      const facts = withPassports(passport({ read: reading(rightValues) }));

      expect(isConditionMet(modelAndMass, preparedSession(), facts)).toBe(true);
    });

    it("are not met by values split across two Passports", () => {
      const { "identifiersAndProductData.batteryModelIdentifier": model, ...mass } = rightValues;
      const facts = withPassports(
        passport({
          id: "passport-1",
          read: reading({ "identifiersAndProductData.batteryModelIdentifier": model }),
        }),
        passport({ id: "passport-2", read: reading(mass) }),
      );

      expect(isConditionMet(modelAndMass, preparedSession(), facts)).toBe(false);
    });

    it("are not met by a Passport that doesn't count", () => {
      const facts = withPassports(
        passport({ read: reading(rightValues), shellAssetIds: ["urn:example:textile"] }),
      );

      expect(isConditionMet(modelAndMass, preparedSession(), facts)).toBe(false);
    });
  });

  describe("visible to everyone", () => {
    it.each([
      ["Draft", false],
      ["Published", true],
      ["Archived", true],
    ] as const)("is met by a counting Passport that is %s: %s", (status, met) => {
      const facts = withPassports(passport({ status }));

      expect(isConditionMet(published, preparedSession(), facts)).toBe(met);
    });
  });

  describe("the label's code file", () => {
    it("is met by a download of a counting Passport's Permalink", () => {
      const facts = { ...withPassports(passport()), downloadedPassportIds: ["passport-1"] };

      expect(isConditionMet(downloaded, preparedSession(), facts)).toBe(true);
    });

    it("is not met by a download of a Passport that doesn't count", () => {
      const facts = {
        ...withPassports(passport({ id: "passport-1", createdAt: minutesAfterStart(0) })),
        downloadedPassportIds: ["passport-1"],
      };

      expect(isConditionMet(downloaded, preparedSession(), facts)).toBe(false);
    });

    it("is not met without a download", () => {
      expect(isConditionMet(downloaded, preparedSession(), withPassports(passport()))).toBe(false);
    });
  });
});
