import { describe, expect, it } from "vitest";
import { ConflictError, ValueError } from "@open-dpp/exception";
import { AccessCode, type AccessCodeHasher, type AccessCodeIssueProps } from "./access-code";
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

  describe("fromPlain", () => {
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
