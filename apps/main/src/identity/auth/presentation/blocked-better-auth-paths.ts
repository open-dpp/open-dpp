/**
 * better-auth routes the app exposes through its own endpoints instead. Matched exactly
 * on the path relative to the auth base path — `includes()` would also catch look-alikes
 * such as `/organization/update-member-role`.
 *
 * - create: organizations are created via `POST /organizations` (policy + settings gates).
 * - update: accepts `data.slug`, which would break the slug = id invariant (#852).
 * - check-slug: with slug = id it would only tell whether an organization id exists.
 * - leave: fires no hook, so the Usage of the member limit would miss the Member who left (#856).
 * - remove-member: Members are removed via `DELETE /organizations/members/:id`, which recounts
 *   the Usage in the same transaction (#856).
 * - admin/remove-user: deletes only the sessions, accounts and the user, and leaves member
 *   rows and still-working api keys behind; accounts are deleted via `DELETE /users/me` (#1326).
 */
export const BLOCKED_BETTER_AUTH_POST_PATHS: ReadonlySet<string> = new Set([
  "/organization/create",
  "/organization/update",
  "/organization/check-slug",
  "/organization/leave",
  "/organization/remove-member",
  "/admin/remove-user",
]);

const AUTH_BASE_SEGMENT = "/auth";
// only the path is read, so any origin will do
const PARSE_ORIGIN = "http://localhost";

/**
 * Path of a request relative to the better-auth base path, without the query string and
 * trailing slashes. It is parsed the way better-auth parses the request before it routes it
 * (origin + `req.url` through the WHATWG URL parser), which resolves dot segments, `%2e%2e`
 * too, and reads `\` as `/`. The raw string would let `/admin/x/../remove-user` past a block.
 */
export function betterAuthPath(url: string): string | undefined {
  let pathname: string;
  try {
    pathname = new URL(`${PARSE_ORIGIN}${url}`).pathname;
  } catch {
    // better-auth cannot build a request from it either
    return undefined;
  }
  const index = pathname.indexOf(`${AUTH_BASE_SEGMENT}/`);
  if (index === -1) {
    return undefined;
  }
  return pathname.slice(index + AUTH_BASE_SEGMENT.length).replace(/\/+$/, "") || "/";
}

export function isBlockedBetterAuthPostPath(url: string): boolean {
  const path = betterAuthPath(url);
  return path !== undefined && BLOCKED_BETTER_AUTH_POST_PATHS.has(path);
}
