import type { INestApplicationContext } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { envSchema } from "./env";
import { baseEnv } from "./env.fixture";
import { EnvModule } from "./env.module";
import { EnvService } from "./env.service";

describe("EnvModule", () => {
  let app: INestApplicationContext | undefined;

  /**
   * Starts an application on exactly `env`: every variable the schema declares is unset
   * first, so nothing leaks in from the shell, dotenvx or CI.
   */
  async function startWith(env: Record<string, string>): Promise<EnvService> {
    for (const key of Object.keys(envSchema.shape)) {
      vi.stubEnv(key, undefined);
    }
    for (const [key, value] of Object.entries(env)) {
      vi.stubEnv(key, value);
    }
    app = await NestFactory.createApplicationContext(EnvModule.forRoot(), {
      logger: false,
      abortOnError: false,
    });
    return app.get(EnvService);
  }

  afterEach(async () => {
    await app?.close();
    app = undefined;
    vi.unstubAllEnvs();
  });

  it("serves the validated environment through EnvService", async () => {
    const env = await startWith({
      ...baseEnv,
      OPEN_DPP_S3_SSL: "TRUE",
      OPEN_DPP_TRUST_PROXY: "2",
      OPEN_DPP_CLAMAV_URL: "",
    });

    // coerced to the schema's output types
    expect(env.get("OPEN_DPP_S3_PORT")).toBe(9000);
    expect(env.get("OPEN_DPP_S3_SSL")).toBe(true);
    expect(env.get("OPEN_DPP_TRUST_PROXY")).toBe(2);
    // defaults for what is not set
    expect(env.get("OPEN_DPP_PORT")).toBe(3000);
    expect(env.get("OPEN_DPP_LOG_LEVEL")).toBe("debug");
    // an empty variable counts as unset
    expect(env.get("OPEN_DPP_CLAMAV_URL")).toBeUndefined();
    // passed through as written
    expect(env.get("OPEN_DPP_URL")).toBe("https://dpp.example.com");
  });

  it("refuses to start and names the variable in front of each problem", async () => {
    const { OPEN_DPP_AUTH_SECRET: _, ...withoutAuthSecret } = baseEnv;

    const startup = startWith({ ...withoutAuthSecret, MISTRAL_DEBUG: "true" });

    await expect(startup).rejects.toThrow(
      "MISTRAL_DEBUG: MISTRAL_DEBUG makes the AI SDK print chat messages to the logs; unset it",
    );
    await expect(startup).rejects.toThrow(/OPEN_DPP_AUTH_SECRET: \S/);
  });
});
