import { createHash, randomBytes } from "node:crypto";
import { ForbiddenError } from "@open-dpp/exception";

/** 256 bits: the token is the Participant's only credential for Challenge actions. */
const TOKEN_BYTES = 32;

export interface ChallengeCookieToken {
  /** What the Challenge cookie holds. Nothing stores it. */
  token: string;
  /** What the Challenge Session stores, to find it by a request's cookie. */
  hash: string;
}

/** The hash a Challenge Session is found by. The token is random enough for a plain SHA-256. */
export function hashChallengeCookieToken(token: string): string {
  return createHash("sha256").update(token).digest("base64url");
}

export function newChallengeCookieToken(): ChallengeCookieToken {
  const token = randomBytes(TOKEN_BYTES).toString("base64url");
  return { token, hash: hashChallengeCookieToken(token) };
}

/** The browser holds no Challenge cookie, or one that names no Challenge Session. */
export class NoChallengeSessionError extends ForbiddenError {
  constructor() {
    super("This browser has no Challenge Session");
  }
}
