import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";
import type { NextFunction, Request, Response } from "express";
import type { ChallengeSessionEndingService } from "../application/services/challenge-session-ending.service";
import { ChallengeSignOutMiddleware } from "./challenge-sign-out.middleware";

const SIGN_OUT_URL = "/api/v2/auth/sign-out";
const COOKIE = "better-auth.session_token=abc; open_dpp_challenge=tok-1";

function signOutThrough(options: { url?: string; cookie?: string; status: number }) {
  const ending = { endInBrowser: vi.fn().mockResolvedValue(undefined) };
  const middleware = new ChallengeSignOutMiddleware(
    ending as unknown as ChallengeSessionEndingService,
  );
  const response = Object.assign(new EventEmitter(), { statusCode: options.status });
  const next = vi.fn();
  middleware.use(
    {
      method: "POST",
      originalUrl: options.url ?? SIGN_OUT_URL,
      headers: { cookie: options.cookie ?? COOKIE },
    } as unknown as Request,
    response as unknown as Response,
    next as unknown as NextFunction,
  );
  response.emit("finish");
  return { ending, next };
}

describe("ChallengeSignOutMiddleware", () => {
  it("ends the Challenge Session of this browser once the sign-out succeeded", () => {
    const { ending, next } = signOutThrough({ status: 200 });

    expect(next).toHaveBeenCalledOnce();
    expect(ending.endInBrowser).toHaveBeenCalledWith("tok-1", "signed-out");
  });

  it("ends nothing when better-auth refused the sign-out", () => {
    const { ending, next } = signOutThrough({ status: 403 });

    expect(next).toHaveBeenCalledOnce();
    expect(ending.endInBrowser).not.toHaveBeenCalled();
  });

  it("ends nothing for other auth requests, or without a Challenge cookie", () => {
    expect(
      signOutThrough({ url: "/api/v2/auth/sign-in/email", status: 200 }).ending.endInBrowser,
    ).not.toHaveBeenCalled();
    expect(
      signOutThrough({ cookie: "better-auth.session_token=abc", status: 200 }).ending.endInBrowser,
    ).not.toHaveBeenCalled();
  });
});
