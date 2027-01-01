import { z } from "zod";
import { isMailConfigured } from "./mail";
import { isHttpsOrLoopbackUrl, parseTrustedClientEnv } from "./trusted-client";

// "<provider>:<owner>/<repo>" or "<provider>:<owner>/<repo>@<branch>". Only "github" is
// supported today; the provider prefix is a seam for other git hosts (GitLab, Bitbucket, a
// self-hosted server) later without changing this env var's shape or breaking existing values.
const OFFICIAL_TEMPLATES_REPO_PATTERN = /^([a-z][a-z0-9-]*):([^/\s]+)\/([^@\s]+)(?:@(\S+))?$/;
const SUPPORTED_OFFICIAL_TEMPLATES_PROVIDERS = ["github"] as const;

// Required while OPEN_DPP_AUTH_CLOUD_ENABLED is true; each missing one is reported by name.
const AUTH_CLOUD_ENV_KEYS = [
  "OPEN_DPP_AUTH_CLOUD_PROVIDER",
  "OPEN_DPP_AUTH_CLOUD_CLIENT_ID",
  "OPEN_DPP_AUTH_CLOUD_CLIENT_SECRET",
  "OPEN_DPP_AUTH_CLOUD_DISCOVERY_URL",
] as const;

const asStrictBoolean = z
  .string()
  .refine((val) => val.toLowerCase() === "true" || val.toLowerCase() === "false", {
    message: 'Expected "true" or "false"',
  })
  .transform((val) => val.toLowerCase() === "true");

// What Express's `trust proxy` (proxy-addr) accepts besides booleans and hop counts.
const TRUST_PROXY_PRESETS = ["loopback", "linklocal", "uniquelocal"];
const trustProxyAddress = z.union([z.ipv4(), z.ipv6(), z.cidrv4(), z.cidrv6()]);

function isTrustProxyValue(value: string): boolean {
  if (/^(?:true|false|\d+)$/i.test(value)) {
    return true;
  }
  return value
    .split(",")
    .map((entry) => entry.trim())
    .every(
      (entry) => TRUST_PROXY_PRESETS.includes(entry) || trustProxyAddress.safeParse(entry).success,
    );
}

/**
 * `KEY=""` in an env file means "not set", like an absent variable (compose also passes
 * unset vars through as empty strings).
 */
const emptyAsUndefined = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (v === "" ? undefined : v), schema);

/** An optional http(s) URL; `KEY=""` counts as unset. */
const optionalHttpUrl = () => emptyAsUndefined(z.url({ protocol: /^https?$/ }).optional());

/**
 * A debug switch of an AI SDK that prints every prompt and reply to stdout. Chat content must
 * never reach the logs, so the app refuses to start while one is set. The Mistral SDK coerces
 * any non-empty value to true, so even `MISTRAL_DEBUG=false` turns it on.
 */
const chatContentDebugSwitch = (name: string) =>
  emptyAsUndefined(
    z.undefined({
      message: `${name} makes the AI SDK print chat messages to the logs; unset it`,
    }),
  );

export const envSchema = z
  .object({
    // Misc
    NODE_ENV: z.coerce.string().optional(),
    // Common
    OPEN_DPP_PORT: z.coerce.number().max(65535).min(0).optional().default(3000),
    OPEN_DPP_URL: z.url().refine(
      (s) => {
        try {
          const u = new URL(s);
          return (u.pathname === "/" || u.pathname === "") && !u.search && !u.hash;
        } catch {
          return false;
        }
      },
      { message: "OPEN_DPP_URL must be an origin (no path, query, or fragment)" },
    ),
    OPEN_DPP_PERMALINK_BASE_URL: z.url().optional(),
    OPEN_DPP_LOG_FORMAT: z.enum(["json", "plain"]).optional().default("plain"),
    OPEN_DPP_LOG_LEVEL: emptyAsUndefined(
      z.enum(["fatal", "error", "warn", "log", "debug", "verbose"]).optional().default("debug"),
    ),
    OPEN_DPP_TRUST_PROXY: emptyAsUndefined(
      z
        .string()
        .optional()
        .refine((value) => value === undefined || isTrustProxyValue(value), {
          message: `Expected "true", "false", a hop count, or a comma-separated list of IP addresses, CIDR ranges or ${TRUST_PROXY_PRESETS.map((preset) => `"${preset}"`).join(", ")}`,
        })
        .transform((value): boolean | number | string => {
          if (value === undefined || value.toLowerCase() === "false") {
            return false;
          }
          if (value.toLowerCase() === "true") {
            return true;
          }
          return /^\d+$/.test(value) ? Number(value) : value;
        }),
    ),
    OPEN_DPP_INSTANCE_BRANDING: z.coerce.string().optional(),
    OPEN_DPP_USAGE_MANAGEMENT_URL: optionalHttpUrl(),
    // Legal documents linked in the footer; terms or privacy also require consent at sign-up
    OPEN_DPP_LEGAL_PRIVACY_POLICY_URL: optionalHttpUrl(),
    OPEN_DPP_LEGAL_TERMS_OF_SERVICE_URL: optionalHttpUrl(),
    OPEN_DPP_LEGAL_IMPRINT_URL: optionalHttpUrl(),
    // Custom domains — organizations can show their passports on a hostname of their own. The
    // reverse proxy in front of open-dpp has to get a certificate for each of them.
    OPEN_DPP_CUSTOM_DOMAINS_ENABLED: emptyAsUndefined(asStrictBoolean.optional().default(true)),
    // Bearer token for the list of all custom domains; the list is not available without it
    OPEN_DPP_CUSTOM_DOMAINS_LIST_TOKEN: emptyAsUndefined(z.string().min(16).optional()),
    // MongoDB
    OPEN_DPP_MONGODB_URI: z.coerce.string().optional(),
    OPEN_DPP_MONGODB_PORT: z.coerce.number().max(65535).min(0).optional(),
    OPEN_DPP_MONGODB_HOST: z.coerce.string().optional(),
    OPEN_DPP_MONGODB_USER: z.coerce.string().optional(),
    OPEN_DPP_MONGODB_PASSWORD: z.coerce.string().optional(),
    OPEN_DPP_MONGODB_DATABASE: z.coerce.string().optional().default("management"),
    // AI
    OPEN_DPP_MISTRAL_API_KEY: z.coerce.string().optional(),
    MISTRAL_DEBUG: chatContentDebugSwitch("MISTRAL_DEBUG"),
    LANGCHAIN_VERBOSE: chatContentDebugSwitch("LANGCHAIN_VERBOSE"),
    // S3
    OPEN_DPP_S3_ENDPOINT: z.coerce.string(),
    OPEN_DPP_S3_PORT: z.coerce.number().max(65535).min(0),
    OPEN_DPP_S3_SSL: asStrictBoolean,
    OPEN_DPP_S3_ACCESS_KEY: z.coerce.string(),
    OPEN_DPP_S3_SECRET_KEY: z.coerce.string(),
    OPEN_DPP_S3_DEFAULT_BUCKET: z.coerce.string().optional().default("open-dpp"),
    OPEN_DPP_S3_PROFILE_PICTURE_BUCKET: z.coerce
      .string()
      .optional()
      .default("open-dpp-profile-pictures"),
    // ClamAV — full URL incl. port; unset or empty disables virus scanning of uploads
    OPEN_DPP_CLAMAV_URL: z.preprocess(
      (v) => (v === "" ? undefined : v),
      z.url({ protocol: /^https?$/ }).optional(),
    ),
    // Official templates — public repo templates are imported from; the default points at the
    // open-dpp project's own repo, override to point at a fork/mirror or a test fixture repo.
    // Format: "<provider>:<owner>/<repo>" or "<provider>:<owner>/<repo>@<branch>"; branch
    // defaults to the repo's default branch when omitted.
    OPEN_DPP_OFFICIAL_TEMPLATES_REPO: z.coerce
      .string()
      .optional()
      .default("github:open-dpp/passport-templates")
      .superRefine((value, ctx) => {
        const match = OFFICIAL_TEMPLATES_REPO_PATTERN.exec(value);
        if (!match) {
          ctx.addIssue({
            code: "custom",
            message:
              'OPEN_DPP_OFFICIAL_TEMPLATES_REPO must look like "<provider>:<owner>/<repo>" or "<provider>:<owner>/<repo>@<branch>"',
          });
          return;
        }
        const [, provider] = match;
        if (!SUPPORTED_OFFICIAL_TEMPLATES_PROVIDERS.includes(provider as "github")) {
          ctx.addIssue({
            code: "custom",
            message: `Unsupported official templates provider "${provider}"; only ${SUPPORTED_OFFICIAL_TEMPLATES_PROVIDERS.map((p) => `"${p}"`).join(", ")} is currently supported`,
          });
        }
      }),
    // Misc
    OPEN_DPP_BUILD_API_DOC: asStrictBoolean.optional().default(false),
    OPEN_DPP_JSON_LIMIT_DEFAULT: z.coerce.string().or(z.number()).optional().default("10mb"),
    OPEN_DPP_JSON_LIMIT_INTEGRATION: z.coerce.string().or(z.number()).optional().default("50mb"),
    // Mail (optional: unset host = mail disabled, links are logged instead)
    OPEN_DPP_MAIL_HOST: emptyAsUndefined(z.string().optional()),
    OPEN_DPP_MAIL_PORT: emptyAsUndefined(
      z.coerce.number().max(65535).min(0).optional().default(587),
    ),
    OPEN_DPP_MAIL_USER: emptyAsUndefined(z.string().optional()),
    OPEN_DPP_MAIL_PASSWORD: emptyAsUndefined(z.string().optional()),
    OPEN_DPP_MAIL_SENDER_ADDRESS: emptyAsUndefined(z.string().optional()),
    // Auth
    OPEN_DPP_AUTH_SECRET: z.coerce.string(),
    OPEN_DPP_AUTH_CLOUD_ENABLED: asStrictBoolean.optional().default(false),
    OPEN_DPP_AUTH_CLOUD_PROVIDER: z.string().optional(),
    OPEN_DPP_AUTH_CLOUD_CLIENT_ID: z.string().optional(),
    OPEN_DPP_AUTH_CLOUD_CLIENT_SECRET: z.string().optional(),
    OPEN_DPP_AUTH_CLOUD_DISCOVERY_URL: z.string().optional(),
    OPEN_DPP_AUTH_ADMIN_USERNAME: z.string().optional(),
    OPEN_DPP_AUTH_ADMIN_PASSWORD: z.string().optional(),
    // OAuth Provider — open-dpp as identity provider for one Trusted Client (GLOSSARY.md).
    // Off by default; when on, the client variables are required and validated (see
    // superRefine), when off they are ignored. EnvService.getTrustedClient() parses them.
    OPEN_DPP_OAUTH_PROVIDER_ENABLED: asStrictBoolean.optional().default(false),
    OPEN_DPP_OAUTH_PROVIDER_CLIENT_ID: emptyAsUndefined(z.string().optional()),
    OPEN_DPP_OAUTH_PROVIDER_CLIENT_SECRET: emptyAsUndefined(z.string().optional()),
    OPEN_DPP_OAUTH_PROVIDER_REDIRECT_URIS: emptyAsUndefined(z.string().optional()),
    OPEN_DPP_OAUTH_PROVIDER_CLIENT_AUTH_METHOD: emptyAsUndefined(z.string().optional()),
    OPEN_DPP_OAUTH_PROVIDER_CLIENT_NAME: emptyAsUndefined(z.string().optional()),
    // Instance Settings
    OPEN_DPP_INSTANCE_SIGNUP_ENABLED: asStrictBoolean.optional(),
    OPEN_DPP_INSTANCE_ORGANIZATION_CREATION_ENABLED: asStrictBoolean.optional(),
    OPEN_DPP_INSTANCE_ORGANIZATION_CREATION_REQUIRES_VERIFIED_EMAIL: asStrictBoolean.optional(),
    OPEN_DPP_INSTANCE_MAIL_ENABLED: asStrictBoolean.optional(),
    // Default Caps
    OPEN_DPP_DEFAULT_MODEL_CREATE_CAP: z.coerce.number().min(0).optional().default(0),
    OPEN_DPP_DEFAULT_AI_TOKEN_QUOTA: z.coerce.number().min(0).optional().default(0),
    OPEN_DPP_DEFAULT_MEDIA_STORAGE_CAP: z.coerce.number().min(0).optional().default(0),
    OPEN_DPP_DEFAULT_ORGANIZATION_MEMBER_CAP: z.coerce.number().min(0).optional().default(0),
  })
  .superRefine((val, ctx) => {
    const hasUri = !!val.OPEN_DPP_MONGODB_URI;
    const hasHostPort =
      !!val.OPEN_DPP_MONGODB_HOST &&
      !!val.OPEN_DPP_MONGODB_PORT &&
      !!val.OPEN_DPP_MONGODB_USER &&
      !!val.OPEN_DPP_MONGODB_PASSWORD;
    if (!hasUri && !hasHostPort) {
      ctx.addIssue({
        code: "custom",
        message:
          "Provide either OPEN_DPP_MONGODB_URI or OPEN_DPP_MONGODB_{HOST/PORT/USER/PASSWORD}.",
        path: ["OPEN_DPP_MONGODB_URI"],
      });
    }
    // if open-dpp cloud as auth provider is enabled, env must be prepared for it
    if (val.OPEN_DPP_AUTH_CLOUD_ENABLED) {
      for (const key of AUTH_CLOUD_ENV_KEYS) {
        if (!val[key]) {
          ctx.addIssue({
            code: "custom",
            message: `OPEN_DPP_AUTH_CLOUD_ENABLED is set to true but ${key} is not set.`,
            path: [key],
          });
        }
      }
    }
    if (isMailConfigured(val) && !val.OPEN_DPP_MAIL_SENDER_ADDRESS) {
      ctx.addIssue({
        code: "custom",
        message: "OPEN_DPP_MAIL_SENDER_ADDRESS is required when OPEN_DPP_MAIL_HOST is set.",
        path: ["OPEN_DPP_MAIL_SENDER_ADDRESS"],
      });
    }
    const hasMailUser = !!val.OPEN_DPP_MAIL_USER;
    const hasMailPassword = !!val.OPEN_DPP_MAIL_PASSWORD;
    if (isMailConfigured(val) && hasMailUser !== hasMailPassword) {
      ctx.addIssue({
        code: "custom",
        message:
          "Provide both OPEN_DPP_MAIL_USER and OPEN_DPP_MAIL_PASSWORD, or neither for a relay without authentication.",
        // addressed to the one that is missing
        path: [hasMailUser ? "OPEN_DPP_MAIL_PASSWORD" : "OPEN_DPP_MAIL_USER"],
      });
    }
    // an enabled OAuth Provider needs its whole Trusted Client; a disabled one ignores it
    if (val.OPEN_DPP_OAUTH_PROVIDER_ENABLED) {
      const trustedClient = parseTrustedClientEnv(val);
      if (!trustedClient.success) {
        for (const { path, message } of trustedClient.issues) {
          ctx.addIssue({ code: "custom", message, path });
        }
      }
      // The issuer and every OAuth endpoint derive from OPEN_DPP_URL. Client credentials,
      // authorization codes and tokens must not cross the network in cleartext, so the
      // origin follows the redirect-URI rule: https, http only on loopback hosts.
      // A value that is no URL at all is already reported by its field schema.
      if (URL.canParse(val.OPEN_DPP_URL) && !isHttpsOrLoopbackUrl(val.OPEN_DPP_URL)) {
        ctx.addIssue({
          code: "custom",
          message:
            "OPEN_DPP_OAUTH_PROVIDER_ENABLED is set to true but OPEN_DPP_URL is not https. The OAuth Provider's issuer derives from it; http is allowed only on loopback hosts.",
          path: ["OPEN_DPP_URL"],
        });
      }
    }
    const hasAuthAdminUsername = !!val.OPEN_DPP_AUTH_ADMIN_USERNAME;
    const hasAuthAdminPassword = !!val.OPEN_DPP_AUTH_ADMIN_PASSWORD;
    if (hasAuthAdminUsername !== hasAuthAdminPassword) {
      ctx.addIssue({
        code: "custom",
        message:
          "Provide both OPEN_DPP_AUTH_ADMIN_USERNAME and OPEN_DPP_AUTH_ADMIN_PASSWORD if you provide at least one of both.",
        // addressed to the one that is missing
        path: [
          hasAuthAdminUsername ? "OPEN_DPP_AUTH_ADMIN_PASSWORD" : "OPEN_DPP_AUTH_ADMIN_USERNAME",
        ],
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

export type NumericEnvKeys = Exclude<
  {
    [K in keyof Env]: Env[K] extends number ? K : never;
  }[keyof Env],
  undefined
>;
