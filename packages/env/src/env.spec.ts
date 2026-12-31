import { describe, expect, it } from "vitest";
import { envSchema } from "./env";
import { baseEnv } from "./env.fixture";

/** The validated environment, as the app reads it; throws when the schema rejects `env`. */
function parseEnv(env: Record<string, string>) {
  return envSchema.parse(env);
}

/** `baseEnv` as an instance without any mail configuration has it. */
const envWithoutMail = Object.fromEntries(
  Object.entries(baseEnv).filter(([key]) => !key.startsWith("OPEN_DPP_MAIL_")),
);

/** What the schema reports for `env`: one entry per problem, addressed by its variable. */
function issuesOf(env: Record<string, string>) {
  const result = envSchema.safeParse(env);
  return result.success ? [] : result.error.issues.map(({ path, message }) => ({ path, message }));
}

describe("envSchema — OPEN_DPP_URL", () => {
  it("accepts a bare origin", () => {
    expect(() => parseEnv({ ...baseEnv, OPEN_DPP_URL: "https://dpp.example.com" })).not.toThrow();
  });

  it("accepts a bare origin with port", () => {
    expect(() => parseEnv({ ...baseEnv, OPEN_DPP_URL: "http://localhost:3000" })).not.toThrow();
  });

  it("rejects when OPEN_DPP_URL includes a path", () => {
    expect(() => parseEnv({ ...baseEnv, OPEN_DPP_URL: "https://dpp.example.com/p" })).toThrow(
      /OPEN_DPP_URL/,
    );
  });

  it("rejects when OPEN_DPP_URL includes a query string", () => {
    expect(() => parseEnv({ ...baseEnv, OPEN_DPP_URL: "https://dpp.example.com?foo=bar" })).toThrow(
      /OPEN_DPP_URL/,
    );
  });

  it("rejects when OPEN_DPP_URL includes a fragment", () => {
    expect(() => parseEnv({ ...baseEnv, OPEN_DPP_URL: "https://dpp.example.com#frag" })).toThrow(
      /OPEN_DPP_URL/,
    );
  });
});

describe("envSchema — mail", () => {
  it("boots without any OPEN_DPP_MAIL_* variable and defaults the port to 587", () => {
    const env = parseEnv(envWithoutMail);
    expect(env.OPEN_DPP_MAIL_HOST).toBeUndefined();
    expect(env.OPEN_DPP_MAIL_PORT).toBe(587);
    expect(env.OPEN_DPP_MAIL_USER).toBeUndefined();
    expect(env.OPEN_DPP_MAIL_SENDER_ADDRESS).toBeUndefined();
  });

  it("treats an empty OPEN_DPP_MAIL_HOST like unset", () => {
    const env = parseEnv({ ...envWithoutMail, OPEN_DPP_MAIL_HOST: "" });
    expect(env.OPEN_DPP_MAIL_HOST).toBeUndefined();
  });

  it("requires OPEN_DPP_MAIL_SENDER_ADDRESS once a host is set", () => {
    expect(() => parseEnv({ ...envWithoutMail, OPEN_DPP_MAIL_HOST: "smtp.example.com" })).toThrow(
      /OPEN_DPP_MAIL_SENDER_ADDRESS/,
    );
  });

  it("accepts a host with a sender and no credentials", () => {
    const env = parseEnv({
      ...envWithoutMail,
      OPEN_DPP_MAIL_HOST: "smtp.example.com",
      OPEN_DPP_MAIL_SENDER_ADDRESS: "noreply@example.com",
    });
    expect(env.OPEN_DPP_MAIL_HOST).toBe("smtp.example.com");
    expect(env.OPEN_DPP_MAIL_USER).toBeUndefined();
    expect(env.OPEN_DPP_MAIL_PASSWORD).toBeUndefined();
  });

  it.each([
    ["OPEN_DPP_MAIL_PASSWORD", "OPEN_DPP_MAIL_USER"],
    ["OPEN_DPP_MAIL_USER", "OPEN_DPP_MAIL_PASSWORD"],
  ])(
    "reports the missing %s when a host and only %s are set",
    (missingKey: string, presentKey: string) => {
      const env = {
        ...envWithoutMail,
        OPEN_DPP_MAIL_HOST: "smtp.example.com",
        OPEN_DPP_MAIL_SENDER_ADDRESS: "noreply@example.com",
        [presentKey]: "mailer",
      };
      const missing = {
        path: [missingKey],
        message:
          "Provide both OPEN_DPP_MAIL_USER and OPEN_DPP_MAIL_PASSWORD, or neither for a relay without authentication.",
      };
      expect(issuesOf(env)).toEqual([missing]);
      expect(issuesOf({ ...env, [missingKey]: "" })).toEqual([missing]);
    },
  );

  it("ignores a single credential while no host is set", () => {
    expect(issuesOf({ ...envWithoutMail, OPEN_DPP_MAIL_USER: "mailer" })).toEqual([]);
  });

  it("parses an explicit port", () => {
    const env = parseEnv({
      ...envWithoutMail,
      OPEN_DPP_MAIL_HOST: "smtp.example.com",
      OPEN_DPP_MAIL_PORT: "465",
      OPEN_DPP_MAIL_SENDER_ADDRESS: "noreply@example.com",
    });
    expect(env.OPEN_DPP_MAIL_PORT).toBe(465);
  });

  it("drops the Mailpit-only variables from the validated env", () => {
    const env = parseEnv({ ...envWithoutMail, OPEN_DPP_MAIL_MAILPIT_SMTP_AUTH: "admin:admin" });
    expect(env).not.toHaveProperty("OPEN_DPP_MAIL_MAILPIT_SMTP_AUTH");
  });
});

describe("envSchema — OPEN_DPP_INSTANCE_MAIL_ENABLED", () => {
  it("is undefined when unset", () => {
    expect(parseEnv(envWithoutMail).OPEN_DPP_INSTANCE_MAIL_ENABLED).toBeUndefined();
  });

  it("parses the strict boolean strings", () => {
    expect(
      parseEnv({ ...envWithoutMail, OPEN_DPP_INSTANCE_MAIL_ENABLED: "false" })
        .OPEN_DPP_INSTANCE_MAIL_ENABLED,
    ).toBe(false);
    expect(
      parseEnv({ ...envWithoutMail, OPEN_DPP_INSTANCE_MAIL_ENABLED: "true" })
        .OPEN_DPP_INSTANCE_MAIL_ENABLED,
    ).toBe(true);
  });

  it("rejects anything but true/false", () => {
    expect(() => parseEnv({ ...envWithoutMail, OPEN_DPP_INSTANCE_MAIL_ENABLED: "yes" })).toThrow(
      /OPEN_DPP_INSTANCE_MAIL_ENABLED/,
    );
  });
});

describe("envSchema — OPEN_DPP_CLAMAV_URL", () => {
  it("accepts a URL with port", () => {
    expect(parseEnv(baseEnv).OPEN_DPP_CLAMAV_URL).toBe("http://localhost:3310");
  });

  it("is optional (virus scanning disabled when omitted)", () => {
    const { OPEN_DPP_CLAMAV_URL: _, ...withoutClamAv } = baseEnv;
    expect(parseEnv(withoutClamAv).OPEN_DPP_CLAMAV_URL).toBeUndefined();
  });

  it("treats an empty string as omitted", () => {
    expect(parseEnv({ ...baseEnv, OPEN_DPP_CLAMAV_URL: "" }).OPEN_DPP_CLAMAV_URL).toBeUndefined();
  });

  it("rejects a value without scheme", () => {
    expect(() => parseEnv({ ...baseEnv, OPEN_DPP_CLAMAV_URL: "clamav-rest:9000" })).toThrow(
      /OPEN_DPP_CLAMAV_URL/,
    );
  });
});

describe.each([
  "OPEN_DPP_USAGE_MANAGEMENT_URL",
  "OPEN_DPP_LEGAL_PRIVACY_POLICY_URL",
  "OPEN_DPP_LEGAL_TERMS_OF_SERVICE_URL",
  "OPEN_DPP_LEGAL_IMPRINT_URL",
] as const)("envSchema — %s (optional http(s) URL)", (key) => {
  it("accepts an https URL", () => {
    expect(parseEnv({ ...baseEnv, [key]: "https://example.com/page" })[key]).toBe(
      "https://example.com/page",
    );
  });

  it("is optional (link hidden when omitted)", () => {
    expect(parseEnv(baseEnv)[key]).toBeUndefined();
  });

  it("treats an empty string as omitted", () => {
    expect(parseEnv({ ...baseEnv, [key]: "" })[key]).toBeUndefined();
  });

  it("rejects a value that is not an http(s) URL", () => {
    expect(() => parseEnv({ ...baseEnv, [key]: "javascript:alert(1)" })).toThrow(new RegExp(key));
    expect(() => parseEnv({ ...baseEnv, [key]: "example.com" })).toThrow(new RegExp(key));
  });
});

describe("envSchema — OPEN_DPP_OAUTH_PROVIDER_* (Trusted Client)", () => {
  const trustedClientEnv = {
    OPEN_DPP_OAUTH_PROVIDER_ENABLED: "true",
    OPEN_DPP_OAUTH_PROVIDER_CLIENT_ID: "landing-page",
    OPEN_DPP_OAUTH_PROVIDER_CLIENT_SECRET: "landing-page-secret",
    OPEN_DPP_OAUTH_PROVIDER_REDIRECT_URIS:
      "https://landing.example.com/auth/callback, https://landing.example.com/auth/callback-2",
  };

  it("is disabled by default", () => {
    const env = parseEnv(baseEnv);

    expect(env.OPEN_DPP_OAUTH_PROVIDER_ENABLED).toBe(false);
    expect(env.OPEN_DPP_OAUTH_PROVIDER_REDIRECT_URIS).toBeUndefined();
  });

  it("rejects a non-boolean enabled flag", () => {
    expect(() => parseEnv({ ...baseEnv, OPEN_DPP_OAUTH_PROVIDER_ENABLED: "yes" })).toThrow(
      /OPEN_DPP_OAUTH_PROVIDER_ENABLED/,
    );
  });

  it("ignores an incomplete Trusted Client while disabled", () => {
    expect(() =>
      parseEnv({
        ...baseEnv,
        OPEN_DPP_OAUTH_PROVIDER_ENABLED: "false",
        OPEN_DPP_OAUTH_PROVIDER_CLIENT_ID: "landing-page",
      }),
    ).not.toThrow();
  });

  it.each([
    ["an unparseable redirect URI", "not a url"],
    ["a plain http redirect URI off loopback", "http://landing.example.com/auth/callback"],
    ["a redirect URI with a fragment", "https://landing.example.com/auth/callback#fragment"],
  ])("ignores %s while disabled", (_label: string, redirectUris: string) => {
    expect(() =>
      parseEnv({
        ...baseEnv,
        OPEN_DPP_OAUTH_PROVIDER_ENABLED: "false",
        OPEN_DPP_OAUTH_PROVIDER_REDIRECT_URIS: redirectUris,
      }),
    ).not.toThrow();
  });

  it("keeps the Trusted Client variables as written when enabled and complete", () => {
    // EnvService.getTrustedClient() parses them into a TrustedClientEnv
    const env = parseEnv({ ...baseEnv, ...trustedClientEnv });

    expect(env.OPEN_DPP_OAUTH_PROVIDER_ENABLED).toBe(true);
    expect(env.OPEN_DPP_OAUTH_PROVIDER_CLIENT_ID).toBe("landing-page");
    expect(env.OPEN_DPP_OAUTH_PROVIDER_CLIENT_SECRET).toBe("landing-page-secret");
    expect(env.OPEN_DPP_OAUTH_PROVIDER_REDIRECT_URIS).toBe(
      trustedClientEnv.OPEN_DPP_OAUTH_PROVIDER_REDIRECT_URIS,
    );
    expect(env.OPEN_DPP_OAUTH_PROVIDER_CLIENT_NAME).toBeUndefined();
  });

  it("keeps the optional client name", () => {
    const env = parseEnv({
      ...baseEnv,
      ...trustedClientEnv,
      OPEN_DPP_OAUTH_PROVIDER_CLIENT_NAME: "Landing page",
    });

    expect(env.OPEN_DPP_OAUTH_PROVIDER_CLIENT_NAME).toBe("Landing page");
  });

  it.each([
    "OPEN_DPP_OAUTH_PROVIDER_CLIENT_ID",
    "OPEN_DPP_OAUTH_PROVIDER_CLIENT_SECRET",
    "OPEN_DPP_OAUTH_PROVIDER_REDIRECT_URIS",
  ] as const)(
    "rejects an enabled provider without %s",
    (missingKey: keyof typeof trustedClientEnv) => {
      const { [missingKey]: _, ...incomplete } = trustedClientEnv;

      expect(() => parseEnv({ ...baseEnv, ...incomplete })).toThrow(
        /OPEN_DPP_OAUTH_PROVIDER_ENABLED/,
      );
    },
  );

  it("rejects an enabled provider whose client authentication method is unknown", () => {
    expect(() =>
      parseEnv({
        ...baseEnv,
        ...trustedClientEnv,
        OPEN_DPP_OAUTH_PROVIDER_CLIENT_AUTH_METHOD: "basic",
      }),
    ).toThrow(/OPEN_DPP_OAUTH_PROVIDER_CLIENT_AUTH_METHOD must be/);
  });

  it("rejects an enabled provider with an empty client secret", () => {
    expect(() =>
      parseEnv({
        ...baseEnv,
        ...trustedClientEnv,
        OPEN_DPP_OAUTH_PROVIDER_CLIENT_SECRET: "",
      }),
    ).toThrow(/OPEN_DPP_OAUTH_PROVIDER_ENABLED/);
  });

  it("accepts an http redirect URI on loopback for local development", () => {
    expect(() =>
      parseEnv({
        ...baseEnv,
        ...trustedClientEnv,
        OPEN_DPP_OAUTH_PROVIDER_REDIRECT_URIS: "http://localhost:3001/auth/callback",
      }),
    ).not.toThrow();
  });

  it.each([
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://[::1]:3000",
    "http://dev.localhost",
  ])(
    "accepts an enabled provider on the http loopback origin %s for local development",
    (origin: string) => {
      expect(() =>
        parseEnv({ ...baseEnv, ...trustedClientEnv, OPEN_DPP_URL: origin }),
      ).not.toThrow();
    },
  );

  it("rejects an enabled provider on a plain http origin off loopback", () => {
    expect(() =>
      parseEnv({ ...baseEnv, ...trustedClientEnv, OPEN_DPP_URL: "http://dpp.example.com" }),
    ).toThrow(/OPEN_DPP_URL/);
  });

  it.each(["ftp://localhost:3000", "ws://127.0.0.1:3000"])(
    "rejects an enabled provider on the loopback origin %s with a non-http(s) scheme",
    (origin: string) => {
      expect(() => parseEnv({ ...baseEnv, ...trustedClientEnv, OPEN_DPP_URL: origin })).toThrow(
        /OPEN_DPP_URL/,
      );
    },
  );

  it("ignores a plain http origin while disabled", () => {
    expect(() => parseEnv({ ...baseEnv, OPEN_DPP_URL: "http://dpp.example.com" })).not.toThrow();
  });

  it.each([
    ["an unparseable value", "not a url"],
    ["a relative path", "https://landing.example.com/auth/callback,/auth/callback"],
    ["a plain http URL off loopback", "http://landing.example.com/auth/callback"],
    ["a fragment", "https://landing.example.com/auth/callback#fragment"],
    ["an empty list", " , "],
  ])("rejects a redirect URI list with %s", (_label: string, redirectUris: string) => {
    expect(() =>
      parseEnv({
        ...baseEnv,
        ...trustedClientEnv,
        OPEN_DPP_OAUTH_PROVIDER_REDIRECT_URIS: redirectUris,
      }),
    ).toThrow(/OPEN_DPP_OAUTH_PROVIDER_REDIRECT_URIS/);
  });
});

describe("envSchema — OPEN_DPP_OFFICIAL_TEMPLATES_REPO", () => {
  it("defaults to the open-dpp project's own repo when omitted", () => {
    expect(parseEnv(baseEnv).OPEN_DPP_OFFICIAL_TEMPLATES_REPO).toBe(
      "github:open-dpp/passport-templates",
    );
  });

  it("accepts a bare owner/repo slug", () => {
    expect(
      parseEnv({ ...baseEnv, OPEN_DPP_OFFICIAL_TEMPLATES_REPO: "github:some-org/some-repo" })
        .OPEN_DPP_OFFICIAL_TEMPLATES_REPO,
    ).toBe("github:some-org/some-repo");
  });

  it("accepts a slug with a pinned branch", () => {
    expect(
      parseEnv({
        ...baseEnv,
        OPEN_DPP_OFFICIAL_TEMPLATES_REPO: "github:some-org/some-repo@staging",
      }).OPEN_DPP_OFFICIAL_TEMPLATES_REPO,
    ).toBe("github:some-org/some-repo@staging");
  });

  it("rejects a value with no provider prefix", () => {
    expect(() =>
      parseEnv({ ...baseEnv, OPEN_DPP_OFFICIAL_TEMPLATES_REPO: "some-org/some-repo" }),
    ).toThrow(/OPEN_DPP_OFFICIAL_TEMPLATES_REPO/);
  });

  it("rejects an unsupported provider", () => {
    expect(
      issuesOf({ ...baseEnv, OPEN_DPP_OFFICIAL_TEMPLATES_REPO: "gitlab:some-org/some-repo" }),
    ).toEqual([
      {
        path: ["OPEN_DPP_OFFICIAL_TEMPLATES_REPO"],
        message:
          'Unsupported official templates provider "gitlab"; only "github" is currently supported',
      },
    ]);
  });
});

describe("envSchema — OPEN_DPP_LOG_LEVEL", () => {
  it("defaults to debug", () => {
    expect(parseEnv(baseEnv).OPEN_DPP_LOG_LEVEL).toBe("debug");
  });

  it("accepts verbose", () => {
    expect(parseEnv({ ...baseEnv, OPEN_DPP_LOG_LEVEL: "verbose" }).OPEN_DPP_LOG_LEVEL).toBe(
      "verbose",
    );
  });

  it("rejects an unknown level", () => {
    expect(() => parseEnv({ ...baseEnv, OPEN_DPP_LOG_LEVEL: "trace" })).toThrow(
      "OPEN_DPP_LOG_LEVEL",
    );
  });
});

describe("envSchema — OPEN_DPP_TRUST_PROXY", () => {
  it("defaults to false", () => {
    expect(parseEnv(baseEnv).OPEN_DPP_TRUST_PROXY).toBe(false);
  });

  it.each([
    ["true", true],
    ["FALSE", false],
    ["2", 2],
    ["loopback, 10.0.0.0/8", "loopback, 10.0.0.0/8"],
    ["203.0.113.7,::1,fe80::/10", "203.0.113.7,::1,fe80::/10"],
  ])("accepts %p", (value: string, expected: boolean | number | string) => {
    expect(parseEnv({ ...baseEnv, OPEN_DPP_TRUST_PROXY: value }).OPEN_DPP_TRUST_PROXY).toBe(
      expected,
    );
  });

  it.each(["yes", "-1", "10.0.0.0/33", "10.0.0.1,", "loopback, proxy.internal"])(
    "rejects %p",
    (value: string) => {
      expect(() => parseEnv({ ...baseEnv, OPEN_DPP_TRUST_PROXY: value })).toThrow(
        "OPEN_DPP_TRUST_PROXY",
      );
    },
  );
});

describe("envSchema — OPEN_DPP_INSTANCE_ORGANIZATION_CREATION_REQUIRES_VERIFIED_EMAIL", () => {
  const NAME = "OPEN_DPP_INSTANCE_ORGANIZATION_CREATION_REQUIRES_VERIFIED_EMAIL";

  it("is unset by default, leaving the setting to the admin", () => {
    expect(parseEnv(baseEnv)[NAME]).toBeUndefined();
  });

  it.each([
    ["true", true],
    ["false", false],
    ["TRUE", true],
  ])("reads %p as a boolean", (value: string, expected: boolean) => {
    expect(parseEnv({ ...baseEnv, [NAME]: value })[NAME]).toBe(expected);
  });

  it.each(["yes", "1", ""])("rejects %p", (value: string) => {
    expect(() => parseEnv({ ...baseEnv, [NAME]: value })).toThrow(NAME);
  });
});

describe("envSchema — custom domains", () => {
  const ENABLED = "OPEN_DPP_CUSTOM_DOMAINS_ENABLED";
  const LIST_TOKEN = "OPEN_DPP_CUSTOM_DOMAINS_LIST_TOKEN";

  it("offers them by default, without a list", () => {
    const env = parseEnv(baseEnv);

    expect(env[ENABLED]).toBe(true);
    expect(env[LIST_TOKEN]).toBeUndefined();
  });

  it("counts an empty value as unset", () => {
    const env = parseEnv({ ...baseEnv, [ENABLED]: "", [LIST_TOKEN]: "" });

    expect(env[ENABLED]).toBe(true);
    expect(env[LIST_TOKEN]).toBeUndefined();
  });

  it("can be turned off", () => {
    expect(parseEnv({ ...baseEnv, [ENABLED]: "false" })[ENABLED]).toBe(false);
  });

  it("rejects anything but true and false", () => {
    expect(() => parseEnv({ ...baseEnv, [ENABLED]: "off" })).toThrow(ENABLED);
  });

  it("rejects a token that is easy to guess", () => {
    expect(() => parseEnv({ ...baseEnv, [LIST_TOKEN]: "a".repeat(15) })).toThrow(LIST_TOKEN);
    expect(parseEnv({ ...baseEnv, [LIST_TOKEN]: "a".repeat(16) })[LIST_TOKEN]).toBe("a".repeat(16));
  });
});

describe("envSchema — AI SDK debug switches", () => {
  it.each(["MISTRAL_DEBUG", "LANGCHAIN_VERBOSE"])("accepts %s unset or empty", (name: string) => {
    expect(() => parseEnv(baseEnv)).not.toThrow();
    expect(() => parseEnv({ ...baseEnv, [name]: "" })).not.toThrow();
  });

  it.each([
    ["MISTRAL_DEBUG", "true"],
    ["MISTRAL_DEBUG", "false"],
    ["LANGCHAIN_VERBOSE", "true"],
  ])("rejects %s=%p, which prints chat messages to the logs", (name: string, value: string) => {
    expect(() => parseEnv({ ...baseEnv, [name]: value })).toThrow(
      `${name} makes the AI SDK print chat messages to the logs`,
    );
  });
});

describe("envSchema — OPEN_DPP_AUTH_CLOUD_*", () => {
  const cloudAuthEnv = {
    OPEN_DPP_AUTH_CLOUD_ENABLED: "true",
    OPEN_DPP_AUTH_CLOUD_PROVIDER: "keycloak",
    OPEN_DPP_AUTH_CLOUD_CLIENT_ID: "open-dpp",
    OPEN_DPP_AUTH_CLOUD_CLIENT_SECRET: "cloud-secret",
    OPEN_DPP_AUTH_CLOUD_DISCOVERY_URL: "https://id.example.com/.well-known/openid-configuration",
  };

  it.each([
    "OPEN_DPP_AUTH_CLOUD_PROVIDER",
    "OPEN_DPP_AUTH_CLOUD_CLIENT_ID",
    "OPEN_DPP_AUTH_CLOUD_CLIENT_SECRET",
    "OPEN_DPP_AUTH_CLOUD_DISCOVERY_URL",
  ] as const)("reports only %s when an enabled cloud auth lacks it", (missingKey) => {
    const { [missingKey]: _, ...incomplete } = cloudAuthEnv;

    expect(issuesOf({ ...baseEnv, ...incomplete })).toEqual([
      {
        path: [missingKey],
        message: `OPEN_DPP_AUTH_CLOUD_ENABLED is set to true but ${missingKey} is not set.`,
      },
    ]);
  });

  it("accepts an enabled cloud auth that is complete", () => {
    expect(issuesOf({ ...baseEnv, ...cloudAuthEnv })).toEqual([]);
  });

  it("ignores an incomplete cloud auth while disabled", () => {
    expect(
      issuesOf({
        ...baseEnv,
        OPEN_DPP_AUTH_CLOUD_ENABLED: "false",
        OPEN_DPP_AUTH_CLOUD_PROVIDER: "keycloak",
      }),
    ).toEqual([]);
  });
});

describe("envSchema — OPEN_DPP_AUTH_ADMIN_*", () => {
  it.each([
    ["OPEN_DPP_AUTH_ADMIN_PASSWORD", "OPEN_DPP_AUTH_ADMIN_USERNAME"],
    ["OPEN_DPP_AUTH_ADMIN_USERNAME", "OPEN_DPP_AUTH_ADMIN_PASSWORD"],
  ])("reports the missing %s when only %s is set", (missingKey: string, presentKey: string) => {
    expect(issuesOf({ ...baseEnv, [presentKey]: "admin" })).toEqual([
      {
        path: [missingKey],
        message:
          "Provide both OPEN_DPP_AUTH_ADMIN_USERNAME and OPEN_DPP_AUTH_ADMIN_PASSWORD if you provide at least one of both.",
      },
    ]);
  });
});
