import type { Challenge, Task, TaskCondition } from "./challenge";
import type { ChallengeSession } from "./challenge-session";

/** Whether a Task's goal is met now, in the Challenge Session's own User and Organization. */
export type ConditionCheck = (condition: TaskCondition) => Promise<boolean>;

/** The active Task if it completes by a condition: a Task the Participant marks done is never checked. */
function activeCheckedTask(
  challengeSession: ChallengeSession,
  challenge: Challenge,
): { task: Task; condition: TaskCondition; since: Date } | undefined {
  const active = challengeSession.activeTaskOf(challenge);
  const completion = active?.task.completion;
  return active && completion?.by === "condition"
    ? { ...active, condition: completion.condition }
    : undefined;
}

/**
 * The poll: only the active Task is checked. A goal met now completes it, stamped with `now`, the
 * first time a check sees it. A Task that this brings up is checked at once, as by an outcome.
 */
export async function completeActiveTask(
  challengeSession: ChallengeSession,
  challenge: Challenge,
  now: Date,
  isMet: ConditionCheck,
): Promise<ChallengeSession> {
  const active = activeCheckedTask(challengeSession, challenge);
  if (!active || !(await isMet(active.condition))) {
    return challengeSession;
  }
  const completed = challengeSession.withTaskCompleted(challenge, active.task.id, {
    at: now,
    alreadyMet: false,
  });
  return completeTasksAlreadyMet(completed, challenge, isMet);
}

/**
 * After an outcome that brings the next Task up, in the same request: a goal met right then was
 * already met when the Task came up. The Participant never saw it, so it asks for no rating and
 * gets the time the Task came up, and the Task after it comes up at once. A goal met by a later
 * poll is an ordinary completion.
 */
export async function completeTasksAlreadyMet(
  challengeSession: ChallengeSession,
  challenge: Challenge,
  isMet: ConditionCheck,
): Promise<ChallengeSession> {
  let current = challengeSession;
  for (
    let active = activeCheckedTask(current, challenge);
    active && (await isMet(active.condition));
    active = activeCheckedTask(current, challenge)
  ) {
    current = current.withTaskCompleted(challenge, active.task.id, {
      at: active.since,
      alreadyMet: true,
    });
  }
  return current;
}
