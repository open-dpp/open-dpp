import type { Logger } from "@nestjs/common";
import type { EventEmitter2 } from "@nestjs/event-emitter";
import { USER_SIGNED_UP_EVENT, UserSignedUpEvent } from "../domain/events/user-signed-up.event";
import { SIGN_UP_EMAIL_PATH } from "./user-legal-consent-hook";

/** The parts of the better-auth endpoint context a `user.create.after` hook reads. */
export interface SignUpHookContext {
  path?: string;
  headers?: Headers | null;
}

/**
 * better-auth `databaseHooks.user.create.after`: announces a sign-up through the sign-up page as
 * `user.signed-up` and waits for its listeners, so their work is done when the sign-up answers.
 * Users created any other way are not announced. It never throws: the User is already stored, and
 * a throwing after-hook would turn the sign-up into an error. A failing listener is logged.
 */
export async function announceSignUp(
  eventEmitter: EventEmitter2 | undefined,
  logger: Logger,
  user: { id: string },
  context: SignUpHookContext | null | undefined,
): Promise<void> {
  if (!eventEmitter || context?.path !== SIGN_UP_EMAIL_PATH) {
    return;
  }
  try {
    await eventEmitter.emitAsync(
      USER_SIGNED_UP_EVENT,
      UserSignedUpEvent.create({
        userId: user.id,
        cookieHeader: context.headers?.get("cookie") ?? undefined,
      }),
    );
  } catch (error) {
    logger.error(`A listener of ${USER_SIGNED_UP_EVENT} failed for User ${user.id}`, error);
  }
}
