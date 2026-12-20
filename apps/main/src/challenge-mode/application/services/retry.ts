import { setTimeout as sleep } from "node:timers/promises";
import { ChallengeSessionChangedError } from "../../infrastructure/adapters/challenge-session.repository";

interface RetryPolicy {
  tries: number;
  /** The longest random pause before trying again, so two requests stop meeting in step. */
  maxPauseMs: number;
}

/**
 * Polls and Replay uploads of several tabs save the Challenge Session in between; each try reloads
 * it first. With ten tabs uploading, three tries were not always enough.
 */
const STALE_SAVE_POLICY: RetryPolicy = { tries: 5, maxPauseMs: 25 };

/** Work nobody waits on: a binding that fails three times is logged. */
const ANY_FAILURE_POLICY: RetryPolicy = { tries: 3, maxPauseMs: 0 };

async function retrying<T>(
  attempt: () => Promise<T>,
  triesAgainAfter: (error: unknown) => boolean,
  policy: RetryPolicy,
): Promise<T> {
  for (let tries = 1; ; tries += 1) {
    try {
      return await attempt();
    } catch (error) {
      if (!triesAgainAfter(error) || tries >= policy.tries) {
        throw error;
      }
      if (policy.maxPauseMs > 0) {
        await sleep(Math.random() * policy.maxPauseMs);
      }
    }
  }
}

/**
 * Runs `attempt` again while it fails because another request saved the Challenge Session in
 * between, at most five times in all. `attempt` must reload what it changes, and decide again. A
 * conflict the domain decides, such as a repeated outcome, is thrown at once: a fresh read decides
 * the same.
 */
export async function retryOnStaleSave<T>(attempt: () => Promise<T>): Promise<T> {
  return retrying(
    attempt,
    (error) => error instanceof ChallengeSessionChangedError,
    STALE_SAVE_POLICY,
  );
}

/** For work that nobody waits on to report a failure: any failure, at most three times in all. */
export async function retryOnAnyFailure<T>(attempt: () => Promise<T>): Promise<T> {
  return retrying(attempt, () => true, ANY_FAILURE_POLICY);
}
