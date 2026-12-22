/** The Challenge Session's own cookie, separate from the better-auth session. */
export const CHALLENGE_COOKIE_NAME = "open_dpp_challenge";

/** The Challenge cookie's token in a `Cookie` header, if the browser sent one. */
export function challengeCookieTokenOf(cookieHeader: string | undefined): string | undefined {
  for (const pair of (cookieHeader ?? "").split(";")) {
    const separator = pair.indexOf("=");
    if (separator > 0 && pair.slice(0, separator).trim() === CHALLENGE_COOKIE_NAME) {
      const value = pair.slice(separator + 1).trim();
      return value.length > 0 ? value : undefined;
    }
  }
  return undefined;
}

/** The Challenge cookie is `Secure` wherever open-dpp is served over HTTPS. */
export function challengeCookieIsSecure(openDppUrl: string): boolean {
  return openDppUrl.startsWith("https:");
}

/**
 * HttpOnly, so no script reads the Participant's only credential; on every path, so every tab of
 * the browser shows the dock; until the deletion date, so withdrawal works there until then.
 */
export function challengeSetCookie(token: string, expires: Date, secure: boolean): string {
  return [
    `${CHALLENGE_COOKIE_NAME}=${token}`,
    "Path=/",
    `Expires=${expires.toUTCString()}`,
    "HttpOnly",
    "SameSite=Lax",
    ...(secure ? ["Secure"] : []),
  ].join("; ");
}

/** Expires the Challenge cookie at once; the same attributes as the cookie it replaces. */
export function challengeDroppedCookie(secure: boolean): string {
  return challengeSetCookie("", new Date(0), secure);
}
