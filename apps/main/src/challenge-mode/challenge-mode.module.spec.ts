import { describe, expect, it } from "vitest";
import { EventEmitterModule } from "@nestjs/event-emitter";
import { MongooseModule } from "@nestjs/mongoose";
import { Test } from "@nestjs/testing";
import { EnvModule, EnvService } from "@open-dpp/env";
import { ValueError } from "@open-dpp/exception";
import { generateMongoConfig } from "../database/config";
import { CHALLENGE_DEFINITIONS, ChallengeModeModule } from "./challenge-mode.module";
import { ChallengeRegistry } from "./domain/challenge-registry";
import { onboarding } from "./domain/definitions/onboarding";

function compileModule(definitions?: readonly unknown[]) {
  const builder = Test.createTestingModule({
    imports: [
      EnvModule.forRoot(),
      // the app provides it globally; the Users module needs it
      EventEmitterModule.forRoot(),
      MongooseModule.forRootAsync({
        imports: [EnvModule],
        useFactory: (configService: EnvService) => ({ ...generateMongoConfig(configService) }),
        inject: [EnvService],
      }),
      ChallengeModeModule,
    ],
  });
  return definitions === undefined
    ? builder.compile()
    : builder.overrideProvider(CHALLENGE_DEFINITIONS).useValue(definitions).compile();
}

describe("ChallengeModeModule", () => {
  it("starts with the shipped Challenges", async () => {
    const module = await compileModule();

    expect(module.get(ChallengeRegistry).find("first-passport")).toBeDefined();
    await module.close();
  });

  it("refuses to start with a broken condition", async () => {
    const broken = {
      ...onboarding,
      tasks: [
        {
          ...onboarding.tasks[0],
          completion: {
            by: "condition",
            condition: { kind: "passport-created" },
          },
        },
      ],
    };

    await expect(compileModule([broken])).rejects.toThrow(ValueError);
  });
});
