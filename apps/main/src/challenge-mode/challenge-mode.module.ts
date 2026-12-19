import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { ChallengeRegistry } from "./domain/challenge-registry";
import { challengeDefinitions } from "./domain/definitions/challenge-definitions";
import { ChallengeSessionRepository } from "./infrastructure/adapters/challenge-session.repository";
import {
  ChallengeSessionDoc,
  ChallengeSessionSchema,
} from "./infrastructure/schemas/challenge-session.schema";

/** The Challenge definitions the registry checks; tests replace them to prove the check. */
export const CHALLENGE_DEFINITIONS = Symbol("CHALLENGE_DEFINITIONS");

@Module({
  imports: [
    MongooseModule.forFeature([{ name: ChallengeSessionDoc.name, schema: ChallengeSessionSchema }]),
  ],
  providers: [
    { provide: CHALLENGE_DEFINITIONS, useValue: challengeDefinitions },
    {
      // Checked whether or not Challenge Mode is on: a broken definition stops the backend
      provide: ChallengeRegistry,
      useFactory: (definitions: readonly unknown[]) => ChallengeRegistry.create(definitions),
      inject: [CHALLENGE_DEFINITIONS],
    },
    ChallengeSessionRepository,
  ],
  exports: [ChallengeRegistry, ChallengeSessionRepository],
})
export class ChallengeModeModule {}
