import { describe, expect, it } from "vitest";
import { validateEnv } from "./env";

const baseEnv = {
  OPEN_DPP_URL: "https://dpp.example.com",
  OPEN_DPP_MONGODB_URI: "mongodb://localhost:27017",
  OPEN_DPP_MONGODB_USER: "admin",
  OPEN_DPP_MONGODB_PASSWORD: "admin",
  OPEN_DPP_MONGODB_DATABASE: "open-dpp",
  OPEN_DPP_S3_ENDPOINT: "localhost",
  OPEN_DPP_S3_PORT: "9000",
  OPEN_DPP_S3_SSL: "false",
  OPEN_DPP_S3_ACCESS_KEY: "rustfsadmin",
  OPEN_DPP_S3_SECRET_KEY: "rustfsadmin",
  OPEN_DPP_CLAMAV_URL: "http://localhost:3310",
  OPEN_DPP_MAIL_HOST: "localhost",
  OPEN_DPP_MAIL_PORT: "1025",
  OPEN_DPP_MAIL_USER: "admin",
  OPEN_DPP_MAIL_PASSWORD: "admin",
  OPEN_DPP_MAIL_SENDER_ADDRESS: "test@example.com",
  OPEN_DPP_AUTH_SECRET: "test-secret",
};

describe("validateEnv — OPEN_DPP_URL", () => {
  it("accepts a bare origin", () => {
    expect(() =>
      validateEnv({ ...baseEnv, OPEN_DPP_URL: "https://dpp.example.com" }),
    ).not.toThrow();
  });

  it("accepts a bare origin with port", () => {
    expect(() => validateEnv({ ...baseEnv, OPEN_DPP_URL: "http://localhost:3000" })).not.toThrow();
  });

  it("rejects when OPEN_DPP_URL includes a path", () => {
    expect(() => validateEnv({ ...baseEnv, OPEN_DPP_URL: "https://dpp.example.com/p" })).toThrow(
      /OPEN_DPP_URL/,
    );
  });

  it("rejects when OPEN_DPP_URL includes a query string", () => {
    expect(() =>
      validateEnv({ ...baseEnv, OPEN_DPP_URL: "https://dpp.example.com?foo=bar" }),
    ).toThrow(/OPEN_DPP_URL/);
  });

  it("rejects when OPEN_DPP_URL includes a fragment", () => {
    expect(() => validateEnv({ ...baseEnv, OPEN_DPP_URL: "https://dpp.example.com#frag" })).toThrow(
      /OPEN_DPP_URL/,
    );
  });
});

describe("validateEnv — OPEN_DPP_CLAMAV_URL", () => {
  it("accepts a URL with port", () => {
    expect(validateEnv(baseEnv).OPEN_DPP_CLAMAV_URL).toBe("http://localhost:3310");
  });

  it("is optional (virus scanning disabled when omitted)", () => {
    const { OPEN_DPP_CLAMAV_URL: _, ...withoutClamAv } = baseEnv;
    expect(validateEnv(withoutClamAv).OPEN_DPP_CLAMAV_URL).toBeUndefined();
  });

  it("treats an empty string as omitted", () => {
    expect(
      validateEnv({ ...baseEnv, OPEN_DPP_CLAMAV_URL: "" }).OPEN_DPP_CLAMAV_URL,
    ).toBeUndefined();
  });

  it("rejects a value without scheme", () => {
    expect(() => validateEnv({ ...baseEnv, OPEN_DPP_CLAMAV_URL: "clamav-rest:9000" })).toThrow(
      /OPEN_DPP_CLAMAV_URL/,
    );
  });
});

describe.each([
  "OPEN_DPP_USAGE_MANAGEMENT_URL",
  "OPEN_DPP_LEGAL_PRIVACY_POLICY_URL",
  "OPEN_DPP_LEGAL_TERMS_OF_SERVICE_URL",
  "OPEN_DPP_LEGAL_IMPRINT_URL",
] as const)("validateEnv — %s (optional http(s) URL)", (key) => {
  it("accepts an https URL", () => {
    expect(validateEnv({ ...baseEnv, [key]: "https://example.com/page" })[key]).toBe(
      "https://example.com/page",
    );
  });

  it("is optional (link hidden when omitted)", () => {
    expect(validateEnv(baseEnv)[key]).toBeUndefined();
  });

  it("treats an empty string as omitted", () => {
    expect(validateEnv({ ...baseEnv, [key]: "" })[key]).toBeUndefined();
  });

  it("rejects a value that is not an http(s) URL", () => {
    expect(() => validateEnv({ ...baseEnv, [key]: "javascript:alert(1)" })).toThrow(
      new RegExp(key),
    );
    expect(() => validateEnv({ ...baseEnv, [key]: "example.com" })).toThrow(new RegExp(key));
  });
});

describe("validateEnv — OPEN_DPP_OAUTH_PROVIDER_* (Trusted Client)", () => {
  const trustedClientEnv = {
    OPEN_DPP_OAUTH_PROVIDER_ENABLED: "true",
    OPEN_DPP_OAUTH_PROVIDER_CLIENT_ID: "landing-page",
    OPEN_DPP_OAUTH_PROVIDER_CLIENT_SECRET: "landing-page-secret",
    OPEN_DPP_OAUTH_PROVIDER_REDIRECT_URIS:
      "https://landing.example.com/auth/callback, https://landing.example.com/auth/callback-2",
  };

  it("is disabled by default", () => {
    const env = validateEnv(baseEnv);

    expect(env.OPEN_DPP_OAUTH_PROVIDER_ENABLED).toBe(false);
    expect(env.OPEN_DPP_OAUTH_PROVIDER_REDIRECT_URIS).toBeUndefined();
  });

  it("rejects a non-boolean enabled flag", () => {
    expect(() => validateEnv({ ...baseEnv, OPEN_DPP_OAUTH_PROVIDER_ENABLED: "yes" })).toThrow(
      /OPEN_DPP_OAUTH_PROVIDER_ENABLED/,
    );
  });

  it("ignores an incomplete Trusted Client while disabled", () => {
    expect(() =>
      validateEnv({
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
      validateEnv({
        ...baseEnv,
        OPEN_DPP_OAUTH_PROVIDER_ENABLED: "false",
        OPEN_DPP_OAUTH_PROVIDER_REDIRECT_URIS: redirectUris,
      }),
    ).not.toThrow();
  });

  it("keeps the Trusted Client variables as written when enabled and complete", () => {
    // EnvService.getTrustedClient() parses them into a TrustedClientEnv
    const env = validateEnv({ ...baseEnv, ...trustedClientEnv });

    expect(env.OPEN_DPP_OAUTH_PROVIDER_ENABLED).toBe(true);
    expect(env.OPEN_DPP_OAUTH_PROVIDER_CLIENT_ID).toBe("landing-page");
    expect(env.OPEN_DPP_OAUTH_PROVIDER_CLIENT_SECRET).toBe("landing-page-secret");
    expect(env.OPEN_DPP_OAUTH_PROVIDER_REDIRECT_URIS).toBe(
      trustedClientEnv.OPEN_DPP_OAUTH_PROVIDER_REDIRECT_URIS,
    );
    expect(env.OPEN_DPP_OAUTH_PROVIDER_CLIENT_NAME).toBeUndefined();
  });

  it("keeps the optional client name", () => {
    const env = validateEnv({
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

      expect(() => validateEnv({ ...baseEnv, ...incomplete })).toThrow(
        /OPEN_DPP_OAUTH_PROVIDER_ENABLED/,
      );
    },
  );

  it("rejects an enabled provider with an empty client secret", () => {
    expect(() =>
      validateEnv({ ...baseEnv, ...trustedClientEnv, OPEN_DPP_OAUTH_PROVIDER_CLIENT_SECRET: "" }),
    ).toThrow(/OPEN_DPP_OAUTH_PROVIDER_ENABLED/);
  });

  it("accepts an http redirect URI on loopback for local development", () => {
    expect(() =>
      validateEnv({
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
        validateEnv({ ...baseEnv, ...trustedClientEnv, OPEN_DPP_URL: origin }),
      ).not.toThrow();
    },
  );

  it("rejects an enabled provider on a plain http origin off loopback", () => {
    expect(() =>
      validateEnv({ ...baseEnv, ...trustedClientEnv, OPEN_DPP_URL: "http://dpp.example.com" }),
    ).toThrow(/OPEN_DPP_URL/);
  });

  it.each(["ftp://localhost:3000", "ws://127.0.0.1:3000"])(
    "rejects an enabled provider on the loopback origin %s with a non-http(s) scheme",
    (origin: string) => {
      expect(() => validateEnv({ ...baseEnv, ...trustedClientEnv, OPEN_DPP_URL: origin })).toThrow(
        /OPEN_DPP_URL/,
      );
    },
  );

  it("ignores a plain http origin while disabled", () => {
    expect(() => validateEnv({ ...baseEnv, OPEN_DPP_URL: "http://dpp.example.com" })).not.toThrow();
  });

  it.each([
    ["an unparseable value", "not a url"],
    ["a relative path", "https://landing.example.com/auth/callback,/auth/callback"],
    ["a plain http URL off loopback", "http://landing.example.com/auth/callback"],
    ["a fragment", "https://landing.example.com/auth/callback#fragment"],
    ["an empty list", " , "],
  ])("rejects a redirect URI list with %s", (_label: string, redirectUris: string) => {
    expect(() =>
      validateEnv({
        ...baseEnv,
        ...trustedClientEnv,
        OPEN_DPP_OAUTH_PROVIDER_REDIRECT_URIS: redirectUris,
      }),
    ).toThrow(/OPEN_DPP_OAUTH_PROVIDER_REDIRECT_URIS/);
  });
});

describe("validateEnv — OPEN_DPP_OFFICIAL_TEMPLATES_REPO", () => {
  it("defaults to the open-dpp project's own repo when omitted", () => {
    expect(validateEnv(baseEnv).OPEN_DPP_OFFICIAL_TEMPLATES_REPO).toBe(
      "github:open-dpp/passport-templates",
    );
  });

  it("accepts a bare owner/repo slug", () => {
    expect(
      validateEnv({ ...baseEnv, OPEN_DPP_OFFICIAL_TEMPLATES_REPO: "github:some-org/some-repo" })
        .OPEN_DPP_OFFICIAL_TEMPLATES_REPO,
    ).toBe("github:some-org/some-repo");
  });

  it("accepts a slug with a pinned branch", () => {
    expect(
      validateEnv({
        ...baseEnv,
        OPEN_DPP_OFFICIAL_TEMPLATES_REPO: "github:some-org/some-repo@staging",
      }).OPEN_DPP_OFFICIAL_TEMPLATES_REPO,
    ).toBe("github:some-org/some-repo@staging");
  });

  it("rejects a value with no provider prefix", () => {
    expect(() =>
      validateEnv({ ...baseEnv, OPEN_DPP_OFFICIAL_TEMPLATES_REPO: "some-org/some-repo" }),
    ).toThrow(/OPEN_DPP_OFFICIAL_TEMPLATES_REPO/);
  });

  it("rejects an unsupported provider", () => {
    expect(() =>
      validateEnv({ ...baseEnv, OPEN_DPP_OFFICIAL_TEMPLATES_REPO: "gitlab:some-org/some-repo" }),
    ).toThrow(/Unsupported official templates provider "gitlab"/);
  });
});

describe("validateEnv — OPEN_DPP_LOG_LEVEL", () => {
  it("defaults to debug", () => {
    expect(validateEnv(baseEnv).OPEN_DPP_LOG_LEVEL).toBe("debug");
  });

  it("accepts verbose", () => {
    expect(validateEnv({ ...baseEnv, OPEN_DPP_LOG_LEVEL: "verbose" }).OPEN_DPP_LOG_LEVEL).toBe(
      "verbose",
    );
  });

  it("rejects an unknown level", () => {
    expect(() => validateEnv({ ...baseEnv, OPEN_DPP_LOG_LEVEL: "trace" })).toThrow(
      "OPEN_DPP_LOG_LEVEL",
    );
  });
});

describe("validateEnv — OPEN_DPP_TRUST_PROXY", () => {
  it("defaults to false", () => {
    expect(validateEnv(baseEnv).OPEN_DPP_TRUST_PROXY).toBe(false);
  });

  it.each([
    ["true", true],
    ["FALSE", false],
    ["2", 2],
    ["loopback, 10.0.0.0/8", "loopback, 10.0.0.0/8"],
    ["203.0.113.7,::1,fe80::/10", "203.0.113.7,::1,fe80::/10"],
  ])("accepts %p", (value: string, expected: boolean | number | string) => {
    expect(validateEnv({ ...baseEnv, OPEN_DPP_TRUST_PROXY: value }).OPEN_DPP_TRUST_PROXY).toBe(
      expected,
    );
  });

  it.each(["yes", "-1", "10.0.0.0/33", "10.0.0.1,", "loopback, proxy.internal"])(
    "rejects %p",
    (value: string) => {
      expect(() => validateEnv({ ...baseEnv, OPEN_DPP_TRUST_PROXY: value })).toThrow(
        "OPEN_DPP_TRUST_PROXY",
      );
    },
  );
});

describe("validateEnv — OPEN_DPP_INSTANCE_ORGANIZATION_CREATION_REQUIRES_VERIFIED_EMAIL", () => {
  const NAME = "OPEN_DPP_INSTANCE_ORGANIZATION_CREATION_REQUIRES_VERIFIED_EMAIL";

  it("is unset by default, leaving the setting to the admin", () => {
    expect(validateEnv(baseEnv)[NAME]).toBeUndefined();
  });

  it.each([
    ["true", true],
    ["false", false],
    ["TRUE", true],
  ])("reads %p as a boolean", (value: string, expected: boolean) => {
    expect(validateEnv({ ...baseEnv, [NAME]: value })[NAME]).toBe(expected);
  });

  it.each(["yes", "1", ""])("rejects %p", (value: string) => {
    expect(() => validateEnv({ ...baseEnv, [NAME]: value })).toThrow(NAME);
  });
});

describe("validateEnv — OPEN_DPP_INSTANCE_CHALLENGE_MODE_ENABLED", () => {
  const NAME = "OPEN_DPP_INSTANCE_CHALLENGE_MODE_ENABLED";

  it("is unset by default, leaving the switch to the admin", () => {
    expect(validateEnv(baseEnv)[NAME]).toBeUndefined();
  });

  it.each([
    ["true", true],
    ["false", false],
  ])("reads %p as a boolean", (value: string, expected: boolean) => {
    expect(validateEnv({ ...baseEnv, [NAME]: value })[NAME]).toBe(expected);
  });

  it.each(["yes", "1", ""])("rejects %p", (value: string) => {
    expect(() => validateEnv({ ...baseEnv, [NAME]: value })).toThrow(NAME);
  });
});

describe("validateEnv — OPEN_DPP_INSTANCE_CHALLENGE_RECORDING_CONTROLLER", () => {
  const NAME = "OPEN_DPP_INSTANCE_CHALLENGE_RECORDING_CONTROLLER";

  it.each([undefined, ""])("leaves the setting to the admin when it is %p", (value) => {
    expect(validateEnv({ ...baseEnv, [NAME]: value })[NAME]).toBeUndefined();
  });

  it("reads one line of name and address, without surrounding spaces", () => {
    expect(validateEnv({ ...baseEnv, [NAME]: " Nordwerk GmbH, Hauptstr. 1 " })[NAME]).toBe(
      "Nordwerk GmbH, Hauptstr. 1",
    );
  });

  it.each(["Nordwerk GmbH\nHauptstr. 1", "x".repeat(201), "   "])("rejects %p", (value: string) => {
    expect(() => validateEnv({ ...baseEnv, [NAME]: value })).toThrow(NAME);
  });
});

describe("validateEnv — OPEN_DPP_INSTANCE_CHALLENGE_PRIVACY_NOTICE_URL", () => {
  const NAME = "OPEN_DPP_INSTANCE_CHALLENGE_PRIVACY_NOTICE_URL";

  it.each([undefined, ""])("leaves the setting to the admin when it is %p", (value) => {
    expect(validateEnv({ ...baseEnv, [NAME]: value })[NAME]).toBeUndefined();
  });

  it("reads an https link", () => {
    expect(validateEnv({ ...baseEnv, [NAME]: "https://nordwerk.example/privacy" })[NAME]).toBe(
      "https://nordwerk.example/privacy",
    );
  });

  it.each(["nordwerk.example/privacy", "ftp://nordwerk.example/privacy"])(
    "rejects %p",
    (value: string) => {
      expect(() => validateEnv({ ...baseEnv, [NAME]: value })).toThrow(NAME);
    },
  );
});

describe("validateEnv — OPEN_DPP_INSTANCE_CHALLENGE_REPLAY_RETENTION_DAYS", () => {
  const NAME = "OPEN_DPP_INSTANCE_CHALLENGE_REPLAY_RETENTION_DAYS";

  it.each([undefined, ""])("leaves the setting to the admin when it is %p", (value) => {
    expect(validateEnv({ ...baseEnv, [NAME]: value })[NAME]).toBeUndefined();
  });

  it.each([
    ["1", 1],
    ["90", 90],
    ["365", 365],
  ])("reads %p as a number of days", (value: string, expected: number) => {
    expect(validateEnv({ ...baseEnv, [NAME]: value })[NAME]).toBe(expected);
  });

  it.each(["0", "366", "1.5", "ninety", "-5"])("rejects %p", (value: string) => {
    expect(() => validateEnv({ ...baseEnv, [NAME]: value })).toThrow(NAME);
  });
});

describe("validateEnv — AI SDK debug switches", () => {
  it.each(["MISTRAL_DEBUG", "LANGCHAIN_VERBOSE"])("accepts %s unset or empty", (name: string) => {
    expect(() => validateEnv(baseEnv)).not.toThrow();
    expect(() => validateEnv({ ...baseEnv, [name]: "" })).not.toThrow();
  });

  it.each([
    ["MISTRAL_DEBUG", "true"],
    ["MISTRAL_DEBUG", "false"],
    ["LANGCHAIN_VERBOSE", "true"],
  ])("rejects %s=%p, which prints chat messages to the logs", (name: string, value: string) => {
    expect(() => validateEnv({ ...baseEnv, [name]: value })).toThrow(
      `${name} makes the AI SDK print chat messages to the logs`,
    );
  });
});
