import { describe, expect, it } from "vitest";
import {
  challengeCookieIsSecure,
  challengeCookieTokenOf,
  challengeDroppedCookie,
  challengeSetCookie,
} from "./challenge-cookie";

describe("the Challenge cookie", () => {
  it("is found among the other cookies of a request", () => {
    expect(
      challengeCookieTokenOf("better-auth.session_token=abc; open_dpp_challenge=tok-1; x=y"),
    ).toBe("tok-1");
  });

  it("is absent without the cookie, or when it is empty", () => {
    expect(challengeCookieTokenOf(undefined)).toBeUndefined();
    expect(challengeCookieTokenOf("better-auth.session_token=abc")).toBeUndefined();
    expect(challengeCookieTokenOf("open_dpp_challenge=")).toBeUndefined();
    expect(challengeCookieTokenOf("not_open_dpp_challenge=tok-1")).toBeUndefined();
  });

  it("is HttpOnly on every path until the given date, and Secure on https only", () => {
    const expires = new Date("2027-05-30T09:00:00.000Z");

    expect(challengeSetCookie("tok-1", expires, false)).toBe(
      "open_dpp_challenge=tok-1; Path=/; Expires=Sun, 30 May 2027 09:00:00 GMT; HttpOnly; SameSite=Lax",
    );
    expect(challengeSetCookie("tok-1", expires, true)).toMatch(/; Secure$/);
  });

  it("is Secure wherever open-dpp is served over https", () => {
    expect(challengeCookieIsSecure("https://dpp.example.com")).toBe(true);
    expect(challengeCookieIsSecure("http://localhost:3000")).toBe(false);
  });

  it("is dropped by one that expired long ago, with the same attributes", () => {
    expect(challengeDroppedCookie(false)).toBe(
      "open_dpp_challenge=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; SameSite=Lax",
    );
    expect(challengeDroppedCookie(true)).toMatch(/; Secure$/);
  });
});
