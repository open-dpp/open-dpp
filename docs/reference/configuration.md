---
outline: deep
---

# Configuration

open-dpp is configured through environment variables. Some settings can also be changed in the admin UI, but environment variables always take precedence.

## Common

| Variable                        | Type                                                          | Required | Default | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------- | ------------------------------------------------------------- | -------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `OPEN_DPP_PORT`                 | number                                                        | No       | `3000`  | HTTP port for the main service.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `OPEN_DPP_URL`                  | URL                                                           | Yes      | –       | Public base URL of open-dpp (`https://your-open-dpp.example`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `OPEN_DPP_LOG_FORMAT`           | `json` \| `plain`                                             | No       | `plain` | Log output format.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `OPEN_DPP_LOG_LEVEL`            | `fatal` \| `error` \| `warn` \| `log` \| `debug` \| `verbose` | No       | `debug` | Most verbose level that is printed. Requests are logged at `debug`, successfully served frontend assets (JS, CSS, images, …) at `verbose`, and failed requests at `warn` (4xx) or `error` (5xx). While mail is off, Mail Links are printed at every level.                                                                                                                                                                                                                                                                                                                                                                                         |
| `OPEN_DPP_TRUST_PROXY`          | `true` \| `false` \| number \| string                         | No       | `false` | Express [`trust proxy`](https://expressjs.com/en/guide/behind-proxies.html) setting. Set it when running behind a reverse proxy so the real client IP is logged and used for open-dpp's own rate limits (the note below covers the limits on sign-in): a hop count (`1`), or a comma-separated list of trusted proxy IP addresses, CIDR ranges and the presets `loopback`, `linklocal` and `uniquelocal` (`loopback, 10.0.0.0/8`). Netmask notation (`10.0.0.0/255.0.0.0`) and hostnames are not accepted, and invalid values stop open-dpp at startup. `true` trusts any `X-Forwarded-For`, so only use it if open-dpp is not reachable directly. |
| `OPEN_DPP_INSTANCE_BRANDING`    | string                                                        | No       | –       | Optional instance branding image location.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `OPEN_DPP_USAGE_MANAGEMENT_URL` | URL                                                           | No       | –       | http(s) URL where users manage their usage. When set, a button to it appears on the usage page. `{organizationId}` in the URL is replaced with the current organization's ID (e.g. `https://billing.example.com/organizations/{organizationId}`).                                                                                                                                                                                                                                                                                                                                                                                                  |

> The limits the authentication library puts on sign-in, sign-up and password reset do not follow `OPEN_DPP_TRUST_PROXY`. They apply in production mode and count per client IP address, which the library takes from `X-Forwarded-For` and only while that header holds exactly one address. Requests that arrive with several addresses (more than one proxy hop in front of open-dpp) or without the header share one counter per endpoint: three sign-in or sign-up attempts per ten seconds for the whole instance. Behind several proxies, have the one next to open-dpp pass the client address alone.

## Database

| Variable                    | Type   | Required    | Default      | Description                        |
| --------------------------- | ------ | ----------- | ------------ | ---------------------------------- |
| `OPEN_DPP_MONGODB_URI`      | string | Conditional | –            | Full MongoDB connection URI.       |
| `OPEN_DPP_MONGODB_HOST`     | string | Conditional | –            | MongoDB host (when not using URI). |
| `OPEN_DPP_MONGODB_PORT`     | number | Conditional | –            | MongoDB port (when not using URI). |
| `OPEN_DPP_MONGODB_USER`     | string | Conditional | –            | MongoDB username.                  |
| `OPEN_DPP_MONGODB_PASSWORD` | string | Conditional | –            | MongoDB password.                  |
| `OPEN_DPP_MONGODB_DATABASE` | string | Conditional | `management` | MongoDB database name.             |

> `OPEN_DPP_MONGODB_URI` **or** `OPEN_DPP_MONGODB_HOST`, `OPEN_DPP_MONGODB_PORT`, `OPEN_DPP_MONGODB_PASSWORD` and `OPEN_DPP_MONGODB_USER` must be provided.

## AI Integration

| Variable                   | Type   | Required | Default | Description                      |
| -------------------------- | ------ | -------- | ------- | -------------------------------- |
| `OPEN_DPP_MISTRAL_API_KEY` | string | Yes      | –       | API key for Mistral integration. |

> `MISTRAL_DEBUG` and `LANGCHAIN_VERBOSE` must not be set. They make the Mistral SDK and LangChain print every chat message and reply to the logs, so open-dpp refuses to start while either has a value. The Mistral SDK treats any non-empty value as on, even `false`.

## S3 storage

| Variable                             | Type                    | Required | Default                     | Description                                      |
| ------------------------------------ | ----------------------- | -------- | --------------------------- | ------------------------------------------------ |
| `OPEN_DPP_S3_ENDPOINT`               | string                  | Yes      | –                           | S3 endpoint hostname/address.                    |
| `OPEN_DPP_S3_PORT`                   | number                  | Yes      | –                           | S3 endpoint port.                                |
| `OPEN_DPP_S3_SSL`                    | boolean (string-parsed) | Yes      | –                           | Enable SSL for S3 connection (`"true"` => true). |
| `OPEN_DPP_S3_ACCESS_KEY`             | string                  | Yes      | –                           | S3 access key.                                   |
| `OPEN_DPP_S3_SECRET_KEY`             | string                  | Yes      | –                           | S3 secret key.                                   |
| `OPEN_DPP_S3_DEFAULT_BUCKET`         | string                  | No       | `open-dpp`                  | Default bucket name.                             |
| `OPEN_DPP_S3_PROFILE_PICTURE_BUCKET` | string                  | No       | `open-dpp-profile-pictures` | Profile picture bucket name.                     |

## ClamAV

| Variable              | Type       | Required | Default | Description                                                                                                                                                                                                                                                       |
| --------------------- | ---------- | -------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `OPEN_DPP_CLAMAV_URL` | URL (http) | No       | –       | clamav-rest endpoint incl. port, e.g. `http://clamav-rest:9000`. Unset or empty disables virus scanning: uploads are accepted **unscanned** and a warning is logged at startup. See the [Production setup](/guides/production-setup#virus-scanning-clamav) guide. |

## Mail

| Variable                       | Type   | Required    | Default | Description                                                                                            |
| ------------------------------ | ------ | ----------- | ------- | ------------------------------------------------------------------------------------------------------ |
| `OPEN_DPP_MAIL_HOST`           | string | No          | –       | SMTP host. Unset (or empty) ⇒ mail is disabled and mail links are written to the log.                  |
| `OPEN_DPP_MAIL_PORT`           | number | No          | `587`   | SMTP port. `465` switches to implicit TLS; other ports upgrade via STARTTLS when the server offers it. |
| `OPEN_DPP_MAIL_USER`           | string | Conditional | –       | SMTP username.                                                                                         |
| `OPEN_DPP_MAIL_PASSWORD`       | string | Conditional | –       | SMTP password.                                                                                         |
| `OPEN_DPP_MAIL_SENDER_ADDRESS` | string | Conditional | –       | Sender address used in outgoing emails. Required when `OPEN_DPP_MAIL_HOST` is set.                     |

> When `OPEN_DPP_MAIL_HOST` is set, `OPEN_DPP_MAIL_USER` and `OPEN_DPP_MAIL_PASSWORD` must be provided together, or both omitted for a relay without authentication.
>
> See the [Production setup guide](/guides/production-setup#mail-smtp) for the full behaviour of the disabled mode.

## Authentication

| Variable                       | Type   | Required    | Default | Description                        |
| ------------------------------ | ------ | ----------- | ------- | ---------------------------------- |
| `OPEN_DPP_AUTH_SECRET`         | string | Yes         | –       | Authentication secret.             |
| `OPEN_DPP_AUTH_ADMIN_USERNAME` | string | Conditional | –       | Optional admin bootstrap username. |
| `OPEN_DPP_AUTH_ADMIN_PASSWORD` | string | Conditional | –       | Optional admin bootstrap password. |

> `OPEN_DPP_AUTH_ADMIN_USERNAME` and `OPEN_DPP_AUTH_ADMIN_PASSWORD` must be provided together (both set or both omitted).

## OAuth Provider

| Variable                                     | Type                                          | Required    | Default               | Description                                                                                                                                                                                                                                                           |
| -------------------------------------------- | --------------------------------------------- | ----------- | --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `OPEN_DPP_OAUTH_PROVIDER_ENABLED`            | strict boolean (string)                       | No          | `false`               | Lets open-dpp act as OpenID Connect provider for one operator-configured Trusted Client; value must be `"true"` or `"false"`. Unset or `"false"` = open-dpp is nobody's identity provider. See the [Production setup](/guides/production-setup#oauth-provider) guide. |
| `OPEN_DPP_OAUTH_PROVIDER_CLIENT_ID`          | string                                        | Conditional | –                     | The Trusted Client's `client_id`.                                                                                                                                                                                                                                     |
| `OPEN_DPP_OAUTH_PROVIDER_CLIENT_SECRET`      | string                                        | Conditional | –                     | The Trusted Client's `client_secret`; stored as a salted scrypt hash (as User passwords are), re-applied on every startup.                                                                                                                                            |
| `OPEN_DPP_OAUTH_PROVIDER_REDIRECT_URIS`      | string (comma-separated)                      | Conditional | –                     | The Trusted Client's callback URLs: absolute `https` URLs without a fragment (`http` only on loopback hosts).                                                                                                                                                         |
| `OPEN_DPP_OAUTH_PROVIDER_CLIENT_AUTH_METHOD` | `client_secret_basic` \| `client_secret_post` | No          | `client_secret_basic` | How the Trusted Client sends its secret to the token, revoke and introspect endpoints: in an HTTP Basic header or in the form body. open-dpp accepts only this one.                                                                                                   |
| `OPEN_DPP_OAUTH_PROVIDER_CLIENT_NAME`        | string                                        | No          | –                     | Display name of the Trusted Client; defaults to the client id.                                                                                                                                                                                                        |

> `OPEN_DPP_OAUTH_PROVIDER_CLIENT_ID`, `OPEN_DPP_OAUTH_PROVIDER_CLIENT_SECRET` and `OPEN_DPP_OAUTH_PROVIDER_REDIRECT_URIS` are required while `OPEN_DPP_OAUTH_PROVIDER_ENABLED` is `"true"` and ignored otherwise, and `OPEN_DPP_URL` must then be an `https` origin (`http` only on loopback hosts) because the issuer derives from it. An empty value counts as unset. The Trusted Client is written from these variables on every startup, so changes need a restart; token lifetimes are fixed (access token 15 minutes, refresh token 7 days sliding). The contract the Trusted Client follows is in [Integrating a Trusted Client](/guides/production-setup#integrating-a-trusted-client).

## Instance settings

| Variable                                                          | Type                    | Required | Default | Description                                                                                                                       |
| ----------------------------------------------------------------- | ----------------------- | -------- | ------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `OPEN_DPP_INSTANCE_SIGNUP_ENABLED`                                | strict boolean (string) | No       | true    | Allows/disables signup; value must be `"true"` or `"false"`.                                                                      |
| `OPEN_DPP_INSTANCE_ORGANIZATION_CREATION_ENABLED`                 | strict boolean (string) | No       | true    | Allows/disables creation of organizations for users which are not admins; value must be `"true"` or `"false"`.                    |
| `OPEN_DPP_INSTANCE_ORGANIZATION_CREATION_REQUIRES_VERIFIED_EMAIL` | strict boolean (string) | No       | false   | Requires a verified email address to create an organization, for users which are not admins; value must be `"true"` or `"false"`. |
| `OPEN_DPP_INSTANCE_MAIL_ENABLED`                                  | strict boolean (string) | No       | true    | Locks the admin "Sending mail enabled" toggle; ignored (mail stays off) while `OPEN_DPP_MAIL_HOST` is unset.                      |

> An admin can change each of these settings on the instance settings page. A variable that is set wins over the stored value and locks the setting on that page. The stored value is kept and applies again once the variable is removed.
>
> While a verified email address is required, a user who has not verified theirs gets `403 Forbidden` from `POST /organizations`, and the create-organization page shows how to verify it, with a button that sends the verification email again, instead of the form. The check reads the verification on every request, so a user who verifies their address can create an organization without signing in again. Users invited to an existing organization are not affected. The requirement only helps when the verification email arrives, so check the [mail settings](#mail) before turning it on. `GET /instance-settings/public` returns the setting as `organizationCreationRequiresVerifiedEmail` to signed-in users.

## Custom domains

| Variable                             | Type                    | Required | Default | Description                                                                                                                                                                     |
| ------------------------------------ | ----------------------- | -------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `OPEN_DPP_CUSTOM_DOMAINS_ENABLED`    | strict boolean (string) | No       | `true`  | Lets organizations show their passports on a subdomain of their own; value must be `"true"` or `"false"`. The reverse proxy has to get a certificate for each of these domains. |
| `OPEN_DPP_CUSTOM_DOMAINS_LIST_TOKEN` | string (>= 16)          | No       | –       | Bearer token for `GET /custom-domains`, the list of all custom domains that need a certificate. The list is not available without it.                                           |

> See the [Custom domains](/guides/custom-domains#running-an-instance-with-custom-domains) guide for what the reverse proxy has to do. An empty value counts as unset.

## Legal links

| Variable                              | Type | Required | Default | Description                          |
| ------------------------------------- | ---- | -------- | ------- | ------------------------------------ |
| `OPEN_DPP_LEGAL_PRIVACY_POLICY_URL`   | URL  | No       | –       | http(s) URL of the privacy policy.   |
| `OPEN_DPP_LEGAL_TERMS_OF_SERVICE_URL` | URL  | No       | –       | http(s) URL of the terms of service. |
| `OPEN_DPP_LEGAL_IMPRINT_URL`          | URL  | No       | –       | http(s) URL of the imprint.          |

> Each link that is set shows in the app sidebar, in the footer of the public passport view, and in the footer of pages without a sidebar, such as sign-in and sign-up. An empty value counts as unset, and a value that is not an http(s) URL stops open-dpp at startup. `GET /instance-settings/public` returns the links as `legalLinks` to everyone.

> While `OPEN_DPP_LEGAL_PRIVACY_POLICY_URL` or `OPEN_DPP_LEGAL_TERMS_OF_SERVICE_URL` is set, sign-up requires consent: the sign-up form shows a checkbox, and the server rejects a sign-up request without `termsAccepted: true` (400 `TERMS_NOT_ACCEPTED`). The time of consent is stored on the user as `termsAcceptedAt`. Users created by an admin are not asked, and `OPEN_DPP_LEGAL_IMPRINT_URL` alone does not turn consent on.

## Official templates

| Variable                           | Type   | Required | Default                              | Description                                                                                                                                                                                                                           |
| ---------------------------------- | ------ | -------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `OPEN_DPP_OFFICIAL_TEMPLATES_REPO` | string | No       | `github:open-dpp/passport-templates` | Source repository for official templates, in the form `<provider>:<owner>/<repo>` or `<provider>:<owner>/<repo>@<branch>`. The branch defaults to the repository's default branch when omitted. Only `github` is currently supported. |

> Official templates are imported into an organization automatically when it's created, and can be re-imported at any time via "Import official templates" on the templates page — for example after adding a template to the repo, or if the initial import at organization-creation time failed (e.g. the repository was briefly unreachable).

## Default caps

| Variable                                   | Type          | Required | Default | Description                                                     |
| ------------------------------------------ | ------------- | -------- | ------- | --------------------------------------------------------------- |
| `OPEN_DPP_DEFAULT_MODEL_CREATE_CAP`        | number (>= 0) | No       | `0`     | Default number of passports per organization and calendar year. |
| `OPEN_DPP_DEFAULT_AI_TOKEN_QUOTA`          | number (>= 0) | No       | `0`     | Default AI token quota per organization.                        |
| `OPEN_DPP_DEFAULT_MEDIA_STORAGE_CAP`       | number (>= 0) | No       | `0`     | Default media storage cap per organization.                     |
| `OPEN_DPP_DEFAULT_ORGANIZATION_MEMBER_CAP` | number (>= 0) | No       | `0`     | Default member cap per organization.                            |

> A value of `0` means unlimited.

> The passports start over on 1 January and the AI tokens on the first of each month, both at midnight in the time zone of the server. That is UTC in the published image; set the `TZ` environment variable of the container, for example `TZ=Europe/Berlin`, to move it.
