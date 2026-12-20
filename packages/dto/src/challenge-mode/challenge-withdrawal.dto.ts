import { z } from "zod";
import { TypedAccessCodeDtoSchema } from "./challenge-start.dto";

/**
 * Withdrawal after the end, from any browser: the Access Code the Participant started with
 * deletes that Challenge Session's Replay, name and outcomes.
 */
export const WithdrawChallengeSessionDtoSchema = z.object({
  accessCode: TypedAccessCodeDtoSchema,
});
export type WithdrawChallengeSessionDto = z.infer<typeof WithdrawChallengeSessionDtoSchema>;
