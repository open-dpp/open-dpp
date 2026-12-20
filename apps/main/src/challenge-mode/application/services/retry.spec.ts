import { describe, expect, it, vi } from "vitest";
import { ConflictError } from "@open-dpp/exception";
import { ChallengeSessionChangedError } from "../../infrastructure/adapters/challenge-session.repository";
import { retryOnStaleSave } from "./retry";

/** Fails with `error` the first `failures` times, then answers "saved". */
function attemptFailing(failures: number, error: Error = new ChallengeSessionChangedError()) {
  let calls = 0;
  const attempt = vi.fn(async () => {
    calls += 1;
    if (calls <= failures) {
      throw error;
    }
    return "saved";
  });
  return attempt;
}

describe("retryOnStaleSave", () => {
  it("saves at the fifth try, as uploads of several tabs may save in between", async () => {
    const attempt = attemptFailing(4);

    await expect(retryOnStaleSave(attempt)).resolves.toBe("saved");
    expect(attempt).toHaveBeenCalledTimes(5);
  });

  it("gives up after five stale saves", async () => {
    const attempt = attemptFailing(5);

    await expect(retryOnStaleSave(attempt)).rejects.toBeInstanceOf(ChallengeSessionChangedError);
    expect(attempt).toHaveBeenCalledTimes(5);
  });

  it("throws a conflict the domain decided at once", async () => {
    const attempt = attemptFailing(1, new ConflictError("Task given up already"));

    await expect(retryOnStaleSave(attempt)).rejects.toThrow("Task given up already");
    expect(attempt).toHaveBeenCalledTimes(1);
  });
});
