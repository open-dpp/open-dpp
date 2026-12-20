import { describe, expect, it } from "vitest";
import { ConflictError, ValueError } from "@open-dpp/exception";
import {
  AccessCode,
  type AccessCodeHasher,
  type AccessCodeIssueProps,
  AccessCodeNotValidError,
  readTypedAccessCode,
} from "./access-code";
import { firstPassport } from "./definitions/first-passport";

const ISSUED_AT = new Date("2027-03-01T09:00:00.000Z");
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

/** Marks what it hashed, so a test can see exactly which text reached the hasher. */
const hasher: AccessCodeHasher = { hash: (characters) => `hashed:${characters}` };

/** Crockford's base32: digits and capital letters without I, L, O and U. */
const READ_ALOUD_CHARACTER = "[0-9A-HJKMNP-TV-Z]";
const CODE_FORMAT = new RegExp(`^${READ_ALOUD_CHARACTER}{4}-${READ_ALOUD_CHARACTER}{4}$`);

function issueProps(overrides: Partial<AccessCodeIssueProps> = {}): AccessCodeIssueProps {
  return {
    challenge: firstPassport,
    challengeModeEnabled: true,
    issuedByUserId: "admin-1",
    issuedAt: ISSUED_AT,
    ...overrides,
  };
}

function issue() {
  return AccessCode.issue(issueProps(), hasher);
}

function daysAfterIssue(days: number): Date {
  return new Date(ISSUED_AT.getTime() + days * ONE_DAY_MS);
}

describe("AccessCode", () => {
  describe("issue", () => {
    it("gives a code of two groups of four characters that are easy to read aloud", () => {
      const { code } = issue();

      expect(code).toMatch(CODE_FORMAT);
    });

    it("gives a different code each time", () => {
      const codes = new Set(Array.from({ length: 50 }, () => issue().code));

      expect(codes.size).toBe(50);
    });

    it("keeps the Challenge, the issuing admin and the issue time", () => {
      const { accessCode } = issue();

      expect(accessCode.challengeId).toBe("first-passport");
      expect(accessCode.issuedByUserId).toBe("admin-1");
      expect(accessCode.issuedAt).toEqual(ISSUED_AT);
    });

    it("keeps the first four characters as a hint to recognise the code by", () => {
      const { code, accessCode } = issue();

      expect(accessCode.hint).toBe(code.slice(0, 4));
    });

    it("stores the hash of the eight characters without the hyphen, never the code", () => {
      const hashed: string[] = [];
      const recordingHasher: AccessCodeHasher = {
        hash: (characters) => {
          hashed.push(characters);
          return "stored-hash";
        },
      };

      const { code, accessCode } = AccessCode.issue(issueProps(), recordingHasher);
      const characters = code.replace("-", "");

      expect(hashed).toEqual([characters]);
      expect(accessCode.codeHash).toBe("stored-hash");
      expect(JSON.stringify(accessCode.toPlain())).not.toContain(characters);
    });

    it("is refused while Challenge Mode is off, because nobody could use the code", () => {
      const hashed: string[] = [];
      const recordingHasher: AccessCodeHasher = {
        hash: (characters) => {
          hashed.push(characters);
          return "stored-hash";
        },
      };

      expect(() =>
        AccessCode.issue(issueProps({ challengeModeEnabled: false }), recordingHasher),
      ).toThrow(ConflictError);
      expect(hashed).toEqual([]);
    });

    it("expires 7 days after it was issued", () => {
      const { accessCode } = issue();

      expect(accessCode.expiresAt).toEqual(daysAfterIssue(7));
    });
  });

  describe("state", () => {
    it("is unused until it expires", () => {
      const { accessCode } = issue();

      expect(accessCode.stateAt(ISSUED_AT)).toBe("unused");
      expect(accessCode.stateAt(new Date(daysAfterIssue(7).getTime() - 1))).toBe("unused");
    });

    it("is expired from the moment it expires", () => {
      const { accessCode } = issue();

      expect(accessCode.stateAt(daysAfterIssue(7))).toBe("expired");
      expect(accessCode.stateAt(daysAfterIssue(30))).toBe("expired");
    });
  });

  describe("deletion", () => {
    it("is allowed while the code is unused", () => {
      const { accessCode } = issue();

      expect(() => accessCode.assertDeletableAt(daysAfterIssue(6))).not.toThrow();
    });

    it("is refused once the code has expired, because cleanup removes it", () => {
      const { accessCode } = issue();

      expect(() => accessCode.assertDeletableAt(daysAfterIssue(7))).toThrow(ConflictError);
    });
  });

  describe("reading a typed code", () => {
    it("takes the code as issued", () => {
      expect(readTypedAccessCode("K7MQ-4XRT")).toBe("K7MQ4XRT");
    });

    it("forgives lower case, spaces and a missing hyphen", () => {
      expect(readTypedAccessCode(" k7mq 4xrt ")).toBe("K7MQ4XRT");
      expect(readTypedAccessCode("k7mq4xrt")).toBe("K7MQ4XRT");
    });

    it("reads O as 0, and I and L as 1, as Crockford does", () => {
      expect(readTypedAccessCode("KOMQ-IXLT")).toBe("K0MQ1X1T");
    });

    it("refuses anything that is not eight code characters", () => {
      expect(readTypedAccessCode("K7MQ-4XR")).toBeNull();
      expect(readTypedAccessCode("K7MQ-4XRTZ")).toBeNull();
      expect(readTypedAccessCode("K7MQ-4XRU")).toBeNull();
      expect(readTypedAccessCode("")).toBeNull();
    });
  });

  describe("redeeming", () => {
    it("makes the code used by the Challenge Session, at that time", () => {
      const { accessCode } = issue();

      const used = accessCode.redeemFor(firstPassport.id, "session-1", daysAfterIssue(1));

      expect(used.stateAt(daysAfterIssue(1))).toBe("used");
      expect(used.use).toEqual({ at: daysAfterIssue(1), challengeSessionId: "session-1" });
    });

    it("stays used after the date the unused code would have expired", () => {
      const { accessCode } = issue();

      const used = accessCode.redeemFor(firstPassport.id, "session-1", daysAfterIssue(1));

      expect(used.stateAt(daysAfterIssue(30))).toBe("used");
    });

    it("refuses a code issued for another Challenge, as not valid", () => {
      const { accessCode } = issue();

      expect(() => accessCode.redeemFor("onboarding", "session-1", daysAfterIssue(1))).toThrow(
        AccessCodeNotValidError,
      );
    });

    it("refuses an expired code, as not valid", () => {
      const { accessCode } = issue();

      expect(() => accessCode.redeemFor(firstPassport.id, "session-1", daysAfterIssue(7))).toThrow(
        AccessCodeNotValidError,
      );
    });

    it("refuses a used code, as not valid", () => {
      const { accessCode } = issue();
      const used = accessCode.redeemFor(firstPassport.id, "session-1", daysAfterIssue(1));

      expect(() => used.redeemFor(firstPassport.id, "session-2", daysAfterIssue(1))).toThrow(
        AccessCodeNotValidError,
      );
    });

    it("gives one message for every code that is not valid", () => {
      const { accessCode } = issue();
      const used = accessCode.redeemFor(firstPassport.id, "session-1", daysAfterIssue(1));

      expect(() => used.redeemFor(firstPassport.id, "session-2", daysAfterIssue(1))).toThrow(
        "This code is not valid",
      );
    });

    it("can no longer be deleted by an admin once used", () => {
      const { accessCode } = issue();
      const used = accessCode.redeemFor(firstPassport.id, "session-1", daysAfterIssue(1));

      expect(() => used.assertDeletableAt(daysAfterIssue(1))).toThrow(ConflictError);
    });
  });

  describe("releasing after a failed preparation", () => {
    it("makes the code unused again, so the Participant can try again", () => {
      const { accessCode } = issue();
      const used = accessCode.redeemFor(firstPassport.id, "session-1", daysAfterIssue(1));

      const released = used.releasedFrom({ id: "session-1" });

      expect(released.stateAt(daysAfterIssue(1))).toBe("unused");
      expect(released.use).toBeUndefined();
    });

    it("is refused for a code that another Challenge Session used", () => {
      const { accessCode } = issue();
      const used = accessCode.redeemFor(firstPassport.id, "session-1", daysAfterIssue(1));

      expect(() => used.releasedFrom({ id: "session-2" })).toThrow(ConflictError);
    });

    it("is refused for a code nobody used", () => {
      const { accessCode } = issue();

      expect(() => accessCode.releasedFrom({ id: "session-1" })).toThrow(ConflictError);
    });

    it("is refused once the Participant withdrew with the code during the preparation", () => {
      const { accessCode } = issue();
      const used = accessCode.redeemFor(firstPassport.id, "session-1", daysAfterIssue(1));

      expect(() =>
        used.releasedFrom({
          id: "session-1",
          replayDeletion: { at: daysAfterIssue(1), by: "participant" },
        }),
      ).toThrow(ConflictError);
    });
  });

  describe("withdrawing with the code", () => {
    it("names the Challenge Session the code started", () => {
      const { accessCode } = issue();
      const used = accessCode.redeemFor(firstPassport.id, "session-1", daysAfterIssue(1));

      expect(used.challengeSessionIdToWithdraw()).toBe("session-1");
    });

    it("keeps naming it after the unused code would have expired", () => {
      const { accessCode } = issue();
      const used = accessCode.redeemFor(firstPassport.id, "session-1", daysAfterIssue(1));

      expect(used.stateAt(daysAfterIssue(30))).toBe("used");
      expect(used.challengeSessionIdToWithdraw()).toBe("session-1");
    });

    it.each([
      ["unused", () => issue().accessCode],
      [
        "given back after a failed start",
        () =>
          issue()
            .accessCode.redeemFor(firstPassport.id, "session-1", daysAfterIssue(1))
            .releasedFrom({ id: "session-1" }),
      ],
    ])("refuses a code that is %s, as not valid", (_case, accessCode) => {
      expect(() => accessCode().challengeSessionIdToWithdraw()).toThrow(AccessCodeNotValidError);
    });
  });

  describe("fromPlain", () => {
    it("restores a used code", () => {
      const { accessCode } = issue();
      const used = accessCode.redeemFor(firstPassport.id, "session-1", daysAfterIssue(1));

      expect(AccessCode.fromPlain(used.toPlain()).toPlain()).toEqual(used.toPlain());
    });

    it("restores what toPlain gave", () => {
      const { accessCode } = issue();

      const restored = AccessCode.fromPlain(accessCode.toPlain());

      expect(restored.toPlain()).toEqual(accessCode.toPlain());
    });

    it("refuses a hint that is not four characters of the code alphabet", () => {
      const { accessCode } = issue();

      expect(() => AccessCode.fromPlain({ ...accessCode.toPlain(), hint: "K7M" })).toThrow(
        ValueError,
      );
      expect(() => AccessCode.fromPlain({ ...accessCode.toPlain(), hint: "K7MO" })).toThrow(
        ValueError,
      );
    });

    it("refuses an expiry before the issue time", () => {
      const { accessCode } = issue();

      expect(() =>
        AccessCode.fromPlain({ ...accessCode.toPlain(), expiresAt: daysAfterIssue(-1) }),
      ).toThrow(ValueError);
    });
  });
});
