import {
  type ChallengeAvailabilityDto,
  ChallengeAvailabilityDtoSchema,
  type StartedChallengeSessionDto,
  StartedChallengeSessionDtoSchema,
} from "@open-dpp/dto";
import type {
  ChallengeAvailabilityView,
  StartedChallenge,
} from "../application/services/challenge-start.service";

export class ChallengeStartDtoMapper {
  static toAvailabilityDto(view: ChallengeAvailabilityView): ChallengeAvailabilityDto {
    const running = view.runningSession;
    return ChallengeAvailabilityDtoSchema.parse({
      challengeId: view.challengeId,
      title: view.challenge?.title ?? null,
      startKind: view.challenge?.start.kind ?? null,
      availability: view.availability,
      consent: view.consent,
      runningSession: running
        ? {
            challengeId: running.challenge.id,
            title: running.challenge.title,
            startedAt: running.challengeSession.startedAt.toISOString(),
          }
        : null,
    });
  }

  static toStartedDto(started: StartedChallenge): StartedChallengeSessionDto {
    return StartedChallengeSessionDtoSchema.parse({ landing: started.landing });
  }
}
