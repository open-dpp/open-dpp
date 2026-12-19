import { describe, expect, it } from "vitest";
import type { Challenge, Task } from "../challenge";
import { ChallengeRegistry } from "../challenge-registry";
import { challengeDefinitions } from "./challenge-definitions";

// The official template files fix these ids (Light Means of Transport 2.0.1 and Feb 2027)
const LIGHT_MEANS_OF_TRANSPORT_IDS = [
  "935bcce9-cfb4-403d-b902-7ea8aa4ca53b",
  "604be627-fe4c-46da-9459-aabd6a20c01d",
];

function completionsOf(challenge: Challenge) {
  return challenge.tasks.map((task: Task) =>
    task.completion.by === "condition" ? task.completion.condition.kind : "marked done",
  );
}

describe("the shipped Challenges", () => {
  const registry = ChallengeRegistry.create(challengeDefinitions);

  it("pass the checks the backend runs at startup", () => {
    expect(registry.find("onboarding")).toBeDefined();
    expect(registry.find("first-passport")).toBeDefined();
  });

  it("ask for a rating after every Task", () => {
    const tasks = [
      ...registry.find("onboarding")!.tasks,
      ...registry.find("first-passport")!.tasks,
    ];

    expect(tasks.every((task) => task.asksForRating)).toBe(true);
  });

  describe("Getting started", () => {
    const onboarding = registry.find("onboarding")!;

    it("starts before sign-up", () => {
      expect(onboarding.start).toEqual({ kind: "before-sign-up" });
    });

    it("has the decided title and Brief", () => {
      expect(onboarding.title).toEqual({
        en: "Getting started",
        de: "Der Einstieg",
      });
      expect(onboarding.brief.en).toBe(
        "You work at Nordrad Mobility GmbH, an e-bike maker in Dresden. From 18 February 2027, every e-bike battery sold in the EU needs a battery passport, and Nordrad wants to try open-dpp for it. You are the first person at Nordrad to use it. Please use an email address that you have never used with open-dpp before and whose inbox you can open during this session.",
      );
      expect(onboarding.brief.de).toBe(
        "Sie arbeiten bei der Nordrad Mobility GmbH, einem E-Bike-Hersteller in Dresden. Ab dem 18. Februar 2027 braucht jeder in der EU verkaufte E-Bike-Akku einen Batteriepass, und Nordrad möchte dafür open-dpp ausprobieren. Sie sind die erste Person bei Nordrad, die es nutzt. Bitte verwenden Sie eine E-Mail-Adresse, die Sie noch nie für open-dpp verwendet haben und deren Posteingang Sie während dieser Sitzung öffnen können.",
      );
    });

    it("has three Tasks that complete by themselves", () => {
      expect(completionsOf(onboarding)).toEqual([
        "user-bound",
        "user-email-verified",
        "organization-bound",
      ]);
    });
  });

  describe("Your first passport", () => {
    const firstPassport = registry.find("first-passport")!;

    it("starts inside a prepared Organization that holds a Light Means of Transport Template", () => {
      expect(firstPassport.start).toEqual({
        kind: "prepared-organization",
        organizationName: "Nordrad Mobility",
        requiredTemplateGlobalAssetIds: LIGHT_MEANS_OF_TRANSPORT_IDS,
      });
    });

    it("has the decided title and Brief", () => {
      expect(firstPassport.title).toEqual({
        en: "Your first passport",
        de: "Ihr erster Produktpass",
      });
      expect(firstPassport.brief.en).toBe(
        "You work at Nordrad Mobility GmbH, an e-bike maker in Dresden. From 18 February 2027, every e-bike battery sold in the EU needs a battery passport. Nordrad has already set up open-dpp. Your job today is the passport for Nordrad's new e-bike battery.",
      );
      expect(firstPassport.brief.de).toBe(
        "Sie arbeiten bei der Nordrad Mobility GmbH, einem E-Bike-Hersteller in Dresden. Ab dem 18. Februar 2027 braucht jeder in der EU verkaufte E-Bike-Akku einen Batteriepass. Nordrad hat open-dpp bereits eingerichtet. Ihre Aufgabe heute ist der Produktpass für den neuen E-Bike-Akku von Nordrad.",
      );
    });

    it("has five Tasks, the fourth marked done by the Participant", () => {
      expect(completionsOf(firstPassport)).toEqual([
        "passport-created",
        "passport-values",
        "passport-published",
        "marked done",
        "data-carrier-downloaded",
      ]);
    });

    it("counts only Passports from a Light Means of Transport Template", () => {
      const templateIds = firstPassport.tasks.flatMap((task) =>
        task.completion.by === "condition" && "templateGlobalAssetIds" in task.completion.condition
          ? [task.completion.condition.templateGlobalAssetIds]
          : [],
      );

      expect(templateIds).toEqual([
        LIGHT_MEANS_OF_TRANSPORT_IDS,
        LIGHT_MEANS_OF_TRANSPORT_IDS,
        LIGHT_MEANS_OF_TRANSPORT_IDS,
        LIGHT_MEANS_OF_TRANSPORT_IDS,
      ]);
    });

    it("expects model NR-E36-17 and a mass of 2.9 kg", () => {
      expect(firstPassport.tasks[1].completion).toEqual({
        by: "condition",
        condition: {
          kind: "passport-values",
          templateGlobalAssetIds: LIGHT_MEANS_OF_TRANSPORT_IDS,
          values: [
            {
              type: "text",
              path: ["identifiersAndProductData", "batteryModelIdentifier"],
              equals: "NR-E36-17",
            },
            {
              type: "mass",
              path: ["identifiersAndProductData", "batteryMass"],
              kilograms: 2.9,
            },
          ],
        },
      });
    });
  });
});
