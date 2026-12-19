function cookieName(setCookie: string): string {
  return setCookie.slice(0, setCookie.indexOf("=")).trim();
}

/**
 * The `Set-Cookie` values of a sign-out followed by a sign-in in one response. A browser applies
 * them in order, but an expired cookie that a fresh one sets again only adds noise, so it is dropped.
 */
export function mergeSetCookies(expired: readonly string[], fresh: readonly string[]): string[] {
  const freshNames = new Set(fresh.map(cookieName));
  return [...expired.filter((setCookie) => !freshNames.has(cookieName(setCookie))), ...fresh];
}
