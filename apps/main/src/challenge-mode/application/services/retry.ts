import { ConflictError } from "@open-dpp/exception";

/** A poll of another tab may save in between; each try reloads the Challenge Session first. */
const MAX_TRIES = 3;

async function retrying<T>(
  attempt: () => Promise<T>,
  triesAgainAfter: (error: unknown) => boolean,
): Promise<T> {
  for (let tries = 1; ; tries += 1) {
    try {
      return await attempt();
    } catch (error) {
      if (!triesAgainAfter(error) || tries >= MAX_TRIES) {
        throw error;
      }
    }
  }
}

/**
 * Runs `attempt` again while it fails because another request saved the Challenge Session in
 * between, at most three times in all. `attempt` must reload what it changes, and decide again.
 */
export async function retryOnConflict<T>(attempt: () => Promise<T>): Promise<T> {
  return retrying(attempt, (error) => error instanceof ConflictError);
}

/** As `retryOnConflict`, for work that nobody waits on to report a failure: any failure. */
export async function retryOnAnyFailure<T>(attempt: () => Promise<T>): Promise<T> {
  return retrying(attempt, () => true);
}
