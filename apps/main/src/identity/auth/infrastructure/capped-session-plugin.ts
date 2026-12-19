import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthEndpoint } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { z } from "zod";

const CreateCappedSessionBodySchema = z.object({
  userId: z.string().min(1),
  expiresAt: z.iso.datetime(),
});

/**
 * One server-only endpoint, `auth.api.createCappedSession`, that signs a User in until a fixed
 * time, without a password and without renewal. It has no HTTP route. Challenge Mode signs its
 * throwaway Users in with it, until the Challenge Session's time limit.
 *
 * `createAuthEndpoint.serverOnly` is in better-auth's source and used by its own plugins, but not
 * in its plugin docs: re-check it with every upgrade of better-auth.
 */
export function cappedSessionPlugin() {
  return {
    id: "open-dpp-capped-session",
    endpoints: {
      createCappedSession: createAuthEndpoint.serverOnly(
        { method: "POST", body: CreateCappedSessionBodySchema },
        async (ctx) => {
          const user = await ctx.context.internalAdapter.findUserById(ctx.body.userId);
          if (!user) {
            throw new APIError("NOT_FOUND", { message: "User not found" });
          }
          const session = await ctx.context.internalAdapter.createSession(
            user.id,
            true,
            { expiresAt: new Date(ctx.body.expiresAt) },
            // without it, the default length is written over the expiry
            true,
          );
          // dontRememberMe also sets the cookie that keeps getSession from renewing the session
          await setSessionCookie(ctx, { session, user }, true);
          return ctx.json({ sessionId: session.id });
        },
      ),
    },
  } satisfies BetterAuthPlugin;
}
