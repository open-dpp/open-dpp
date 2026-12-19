import type { Challenge } from "../challenge";
import { firstPassport } from "./first-passport";
import { onboarding } from "./onboarding";

/** Every Challenge this instance offers. The registry checks them when the backend starts. */
export const challengeDefinitions: readonly Challenge[] = [onboarding, firstPassport];
