import type { AccessCodeDto } from "@open-dpp/dto";
import { describe, expect, it } from "vitest";
import { makeAccessCode, makeTypedAccessCode } from "./access-code.ts";
import { listedSession } from "./listed-challenge-session.test-helpers.ts";

function accessCodeDto(overrides: Partial<AccessCodeDto> = {}): AccessCodeDto {
  return {
    id: "code-1",
    challengeId: "first-passport",
    hint: "K7MQ",
    issuedAt: "2027-03-01T09:00:00.000Z",
    issuedByName: "Mara L.",
    expiresAt: "2027-03-08T09:00:00.000Z",
    state: "unused",
    usedAt: null,
    challengeSession: null,
    ...overrides,
  };
}

describe("accessCode", () => {
  it("shows its first four characters and masks the rest", () => {
    expect(makeAccessCode(accessCodeDto()).maskedCode()).toBe("K7MQ-····");
  });

  it("can be deleted while it is unused", () => {
    expect(makeAccessCode(accessCodeDto()).isDeletable()).toBe(true);
  });

  it("cannot be deleted once it has started a Challenge Session", () => {
    expect(
      makeAccessCode(
        accessCodeDto({ state: "used", usedAt: "2027-03-02T09:00:00.000Z" }),
      ).isDeletable(),
    ).toBe(false);
  });

  it("cannot be deleted once it has expired, because cleanup removes it", () => {
    expect(makeAccessCode(accessCodeDto({ state: "expired" })).isDeletable()).toBe(false);
  });
});

describe("typedAccessCode", () => {
  it("shows what is typed in upper case, with a hyphen after the fourth character", () => {
    expect(makeTypedAccessCode("k7mq4xrt").shown()).toBe("K7MQ-4XRT");
    expect(makeTypedAccessCode("k7mq4").shown()).toBe("K7MQ-4");
  });

  it("adds no hyphen before a fifth character is typed", () => {
    expect(makeTypedAccessCode("k7m").shown()).toBe("K7M");
    expect(makeTypedAccessCode("K7MQ").shown()).toBe("K7MQ");
    expect(makeTypedAccessCode("").shown()).toBe("");
  });

  it("drops spaces, hyphens and everything else that is not a letter or a digit", () => {
    expect(makeTypedAccessCode(" k7 mq-4x–rt ").shown()).toBe("K7MQ-4XRT");
    expect(makeTypedAccessCode("K7MQ--4XRT").shown()).toBe("K7MQ-4XRT");
  });

  it("keeps at most eight characters", () => {
    expect(makeTypedAccessCode("K7MQ-4XRT-ZZ").shown()).toBe("K7MQ-4XRT");
  });

  it("is complete with eight characters and not before", () => {
    expect(makeTypedAccessCode("k7mq 4xrt").isComplete()).toBe(true);
    expect(makeTypedAccessCode("K7MQ-4XR").isComplete()).toBe(false);
  });
});

describe("accessCode in the list", () => {
  const used = { state: "used", usedAt: "2027-03-02T09:00:00.000Z" } as const;
  const deletedOn = "2027-03-02T10:00:00.000Z";

  it.each([
    ["unused", accessCodeDto(), "unused"],
    ["expired", accessCodeDto({ state: "expired" }), "expired"],
    [
      "used, its session still running",
      accessCodeDto({ ...used, challengeSession: listedSession({ end: null }) }),
      "running",
    ],
    [
      "used, its Replay kept",
      accessCodeDto({ ...used, challengeSession: listedSession() }),
      "used",
    ],
    [
      "used, its Participant withdrew",
      accessCodeDto({
        ...used,
        challengeSession: listedSession({
          end: { at: deletedOn, reason: "withdrawn" },
          replayDeletion: { at: deletedOn, by: "participant" },
        }),
      }),
      "used-withdrawn",
    ],
    [
      "used, its Replay deleted by an admin",
      accessCodeDto({
        ...used,
        challengeSession: listedSession({ replayDeletion: { at: deletedOn, by: "admin" } }),
      }),
      "used-deleted",
    ],
  ] as const)("reads a code that is %s as %s", (_case, dto, expected) => {
    expect(makeAccessCode(dto).listState()).toBe(expected);
  });
});

describe("accessCode's shown Challenge Session", () => {
  it("is the session it started, until its Replay is deleted", () => {
    const session = listedSession();
    const used = { state: "used", usedAt: session.startedAt } as const;

    expect(
      makeAccessCode(accessCodeDto({ ...used, challengeSession: session })).shownSession(),
    ).toBe(session);
    expect(
      makeAccessCode(
        accessCodeDto({
          ...used,
          challengeSession: listedSession({
            replayDeletion: { at: "2027-03-02T10:00:00.000Z", by: "admin" },
          }),
        }),
      ).shownSession(),
    ).toBeNull();
    expect(makeAccessCode(accessCodeDto()).shownSession()).toBeNull();
  });
});
