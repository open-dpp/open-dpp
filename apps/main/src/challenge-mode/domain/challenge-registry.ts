import { ValueError } from "@open-dpp/exception";
import { z } from "zod";
import { type Challenge, ChallengeSchema } from "./challenge";

/** The Challenges this instance offers, defined in code and checked when the backend starts. */
export class ChallengeRegistry {
  private constructor(private readonly challenges: ReadonlyMap<string, Challenge>) {}

  /** Throws a `ValueError` naming the first broken definition, so a broken registry never runs. */
  static create(definitions: readonly unknown[]): ChallengeRegistry {
    const challenges = definitions.map((definition, index) => parseChallenge(definition, index));
    const byId = new Map(challenges.map((challenge) => [challenge.id, challenge]));
    if (byId.size !== challenges.length) {
      throw new ValueError("Challenge ids must be unique");
    }
    return new ChallengeRegistry(byId);
  }

  find(challengeId: string): Challenge | undefined {
    return this.challenges.get(challengeId);
  }

  /** Every Challenge, in the order of the definitions. */
  all(): readonly Challenge[] {
    return [...this.challenges.values()];
  }
}

function parseChallenge(definition: unknown, index: number): Challenge {
  const result = ChallengeSchema.safeParse(definition);
  if (!result.success) {
    throw new ValueError(
      `Challenge definition ${index} is invalid:\n${z.prettifyError(result.error)}`,
    );
  }
  return result.data;
}
