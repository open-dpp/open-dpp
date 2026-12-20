import { describe, expect, it } from "vitest";
import { ValueError } from "@open-dpp/exception";
import { ChallengeRegistry } from "./challenge-registry";

function validTask(overrides: Record<string, unknown> = {}) {
  return {
    id: "get-access",
    goal: {
      en: "Get your own access.",
      de: "Verschaffen Sie sich einen Zugang.",
    },
    completion: { by: "condition", condition: { kind: "user-bound" } },
    asksForRating: true,
    ...overrides,
  };
}

function validChallenge(overrides: Record<string, unknown> = {}) {
  return {
    id: "first-steps",
    title: { en: "First steps", de: "Erste Schritte" },
    brief: {
      en: "You work at a bike maker.",
      de: "Sie arbeiten bei einem Fahrradhersteller.",
    },
    start: { kind: "before-sign-up" },
    tasks: [validTask()],
    ...overrides,
  };
}

describe("ChallengeRegistry", () => {
  it("finds a Challenge by its id", () => {
    const registry = ChallengeRegistry.create([validChallenge()]);

    expect(registry.find("first-steps")?.title.en).toBe("First steps");
    expect(registry.find("unknown")).toBeUndefined();
  });

  it.each([
    ["an id that is not URL-safe", validChallenge({ id: "First Steps" })],
    ["no Tasks", validChallenge({ tasks: [] })],
    ["a title without German", validChallenge({ title: { en: "First steps" } })],
    ["a blank Brief", validChallenge({ brief: { en: "  ", de: "Sie arbeiten." } })],
    ["a blank goal", validChallenge({ tasks: [validTask({ goal: { en: "Go.", de: "" } })] })],
    [
      "a Task id that is not URL-safe",
      validChallenge({ tasks: [validTask({ id: "get_access" })] }),
    ],
    [
      "a Task without completion",
      validChallenge({ tasks: [validTask({ completion: undefined })] }),
    ],
    [
      "a Task marked done that also has a condition",
      validChallenge({
        tasks: [
          validTask({
            completion: {
              by: "participant",
              condition: { kind: "user-bound" },
            },
          }),
        ],
      }),
    ],
    [
      "an unknown condition kind",
      validChallenge({
        tasks: [
          validTask({
            completion: { by: "condition", condition: { kind: "magic" } },
          }),
        ],
      }),
    ],
    [
      "a condition whose parameters fail its kind",
      validChallenge({
        tasks: [
          validTask({
            completion: {
              by: "condition",
              condition: {
                kind: "passport-created",
                templateGlobalAssetIds: [],
              },
            },
          }),
        ],
      }),
    ],
    [
      "a mass expected in a negative amount",
      validChallenge({
        tasks: [
          validTask({
            completion: {
              by: "condition",
              condition: {
                kind: "passport-values",
                templateGlobalAssetIds: ["lmt"],
                values: [
                  {
                    type: "mass",
                    path: ["data", "batteryMass"],
                    kilograms: -1,
                  },
                ],
              },
            },
          }),
        ],
      }),
    ],
    [
      "a Task without the rating flag",
      validChallenge({ tasks: [validTask({ asksForRating: undefined })] }),
    ],
    ["an unknown start", validChallenge({ start: { kind: "somewhere" } })],
    [
      "a prepared Organization without a name",
      validChallenge({
        start: {
          kind: "prepared-organization",
          requiredTemplateGlobalAssetIds: ["lmt"],
        },
      }),
    ],
    [
      "a prepared Organization that requires no Template",
      validChallenge({
        start: {
          kind: "prepared-organization",
          organizationName: "Nordrad Mobility",
          requiredTemplateGlobalAssetIds: [],
        },
      }),
    ],
  ])("refuses a Challenge with %s", (_case, definition) => {
    expect(() => ChallengeRegistry.create([definition])).toThrow(ValueError);
  });

  it("refuses the id withdraw: /challenge/withdraw is the withdrawal page", () => {
    expect(() => ChallengeRegistry.create([validChallenge({ id: "withdraw" })])).toThrow(
      ValueError,
    );
  });

  it("refuses two Challenges with the same id", () => {
    expect(() => ChallengeRegistry.create([validChallenge(), validChallenge()])).toThrow(
      ValueError,
    );
  });

  it("refuses a Challenge with two Tasks of the same id", () => {
    const definition = validChallenge({ tasks: [validTask(), validTask()] });

    expect(() => ChallengeRegistry.create([definition])).toThrow(ValueError);
  });

  it("allows the same Task id in two Challenges", () => {
    const registry = ChallengeRegistry.create([
      validChallenge(),
      validChallenge({ id: "next-steps" }),
    ]);

    expect(registry.find("next-steps")?.tasks[0].id).toBe("get-access");
  });
});
