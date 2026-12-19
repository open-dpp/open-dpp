import { describe, expect, it } from "vitest";
import { hashChallengeCookieToken, newChallengeCookieToken } from "./challenge-cookie-token";

describe("Challenge cookie token", () => {
  it("is a different unguessable token each time", () => {
    const tokens = new Set(Array.from({ length: 50 }, () => newChallengeCookieToken().token));

    expect(tokens.size).toBe(50);
    expect([...tokens].every((token) => token.length >= 43)).toBe(true);
  });

  it("is stored only as its hash", () => {
    const { token, hash } = newChallengeCookieToken();

    expect(hash).not.toContain(token);
    expect(hashChallengeCookieToken(token)).toBe(hash);
  });
});
