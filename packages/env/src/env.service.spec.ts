import { describe, expect, it } from "vitest";
import type { ConfigService } from "@nestjs/config";
import { EnvService } from "./env.service";

function envServiceFor(env: Record<string, unknown>): EnvService {
  const configService = { get: (key: string) => env[key] } as unknown as ConfigService;
  return new EnvService(configService);
}

describe("EnvService.getTrustedClient", () => {
  const trustedClientEnv = {
    OPEN_DPP_OAUTH_PROVIDER_ENABLED: true,
    OPEN_DPP_OAUTH_PROVIDER_CLIENT_ID: "landing-page",
    OPEN_DPP_OAUTH_PROVIDER_CLIENT_SECRET: "landing-page-secret",
    // envSchema keeps the list as written; getTrustedClient() parses it
    OPEN_DPP_OAUTH_PROVIDER_REDIRECT_URIS: "https://landing.example.com/auth/callback",
  };

  it("returns undefined while the OAuth Provider is disabled", () => {
    const service = envServiceFor({
      OPEN_DPP_OAUTH_PROVIDER_ENABLED: false,
      OPEN_DPP_OAUTH_PROVIDER_CLIENT_ID: "landing-page",
    });

    expect(service.getTrustedClient()).toBeUndefined();
  });

  it("returns the Trusted Client while the OAuth Provider is enabled", () => {
    const service = envServiceFor({
      ...trustedClientEnv,
      OPEN_DPP_OAUTH_PROVIDER_CLIENT_NAME: "Landing page",
    });

    expect(service.getTrustedClient()).toEqual({
      clientId: "landing-page",
      clientSecret: "landing-page-secret",
      redirectUris: ["https://landing.example.com/auth/callback"],
      clientAuthMethod: "client_secret_basic",
      clientName: "Landing page",
    });
  });

  it("leaves the client name out when it is not configured", () => {
    expect(envServiceFor(trustedClientEnv).getTrustedClient()).toEqual({
      clientId: "landing-page",
      clientSecret: "landing-page-secret",
      redirectUris: ["https://landing.example.com/auth/callback"],
      clientAuthMethod: "client_secret_basic",
    });
  });

  it("treats an empty client name as unset", () => {
    // ConfigService.get falls back to the raw process.env value when the validated one is
    // undefined, so `OPEN_DPP_OAUTH_PROVIDER_CLIENT_NAME=` arrives here as ""
    const service = envServiceFor({ ...trustedClientEnv, OPEN_DPP_OAUTH_PROVIDER_CLIENT_NAME: "" });

    expect(service.getTrustedClient()).toEqual({
      clientId: "landing-page",
      clientSecret: "landing-page-secret",
      redirectUris: ["https://landing.example.com/auth/callback"],
      clientAuthMethod: "client_secret_basic",
    });
  });

  it("hands on the method the Trusted Client authenticates with", () => {
    const service = envServiceFor({
      ...trustedClientEnv,
      OPEN_DPP_OAUTH_PROVIDER_CLIENT_AUTH_METHOD: "client_secret_post",
    });

    expect(service.getTrustedClient()?.clientAuthMethod).toBe("client_secret_post");
  });

  it("parses a comma-separated redirect URI list", () => {
    const service = envServiceFor({
      ...trustedClientEnv,
      OPEN_DPP_OAUTH_PROVIDER_REDIRECT_URIS:
        "https://landing.example.com/auth/callback, http://localhost:3001/auth/callback",
    });

    expect(service.getTrustedClient()?.redirectUris).toEqual([
      "https://landing.example.com/auth/callback",
      "http://localhost:3001/auth/callback",
    ]);
  });

  it("refuses an enabled provider whose redirect URIs are invalid", () => {
    const service = envServiceFor({
      ...trustedClientEnv,
      OPEN_DPP_OAUTH_PROVIDER_REDIRECT_URIS: "http://landing.example.com/auth/callback",
    });

    expect(() => service.getTrustedClient()).toThrow(/OPEN_DPP_OAUTH_PROVIDER_REDIRECT_URIS/);
  });

  it("refuses an enabled provider whose Trusted Client is incomplete", () => {
    const { OPEN_DPP_OAUTH_PROVIDER_CLIENT_SECRET: _, ...incomplete } = trustedClientEnv;

    expect(() => envServiceFor(incomplete).getTrustedClient()).toThrow(
      /OPEN_DPP_OAUTH_PROVIDER_ENABLED/,
    );
  });
});

describe("EnvService.isMailConfigured", () => {
  it("is true once an SMTP host is set", () => {
    expect(envServiceFor({ OPEN_DPP_MAIL_HOST: "smtp.example.com" }).isMailConfigured()).toBe(true);
  });

  it("is false while no SMTP host is set", () => {
    expect(envServiceFor({}).isMailConfigured()).toBe(false);
  });

  it("treats an empty host like unset", () => {
    // ConfigService falls back to raw process.env, where `KEY=` arrives as ""
    expect(envServiceFor({ OPEN_DPP_MAIL_HOST: "" }).isMailConfigured()).toBe(false);
  });
});
