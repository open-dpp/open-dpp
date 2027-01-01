import { resolve } from "node:path";
import {
  type MockInstance,
  type Mock,
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { ConsoleLogger, Logger, type LogLevel } from "@nestjs/common";
import type { ConfigService } from "@nestjs/config";
import { EnvService } from "@open-dpp/env";
import type { Transporter } from "nodemailer";
import { logLevelsUpTo } from "../common/logging/log-levels";
import { InstanceSettingsService } from "../instance-settings/application/services/instance-settings.service";
import { BaseEmail } from "./domain/base-email";
import { EmailChangeNotificationMail } from "./domain/email-change-notification-mail";
import { EmailTemplate } from "./domain/email-template";
import { GuestAccessRevokedMail } from "./domain/guest-access-revoked-mail";
import { GuestRoleChangedMail } from "./domain/guest-role-changed-mail";
import { InviteGuestMail } from "./domain/invite-guest-mail";
import { EmailService } from "./email.service";

interface CapturedMail {
  html: string;
}

// In production the service runs as CommonJS, where `__dirname` resolves to the
// compiled email directory that the .mjml templates are copied next to. The Jest
// ESM runtime defines no `__dirname`, so we point it at the source email
// directory where the templates actually live (Jest runs with apps/main as cwd).
const moduleDir = resolve(process.cwd(), "src/email");

type SendMail = Mock<(options: { html: string }) => Promise<void>>;

const envWith = (values: Record<string, unknown>) =>
  new EnvService({ get: (key: string) => values[key] } as unknown as ConfigService);

const settingsWith = (mailEnabled: boolean) =>
  ({
    getSettings: vi.fn(async () => ({ mailEnabled: { value: mailEnabled } })),
  }) as unknown as InstanceSettingsService;

const SMTP_ENV = {
  OPEN_DPP_MAIL_HOST: "smtp.example.com",
  OPEN_DPP_MAIL_PORT: 587,
  OPEN_DPP_MAIL_SENDER_ADDRESS: "noreply@open-dpp.test",
};

/** A fake SMTP transporter, plus its sendMail mock to assert on. */
function smtpStub(): { transporter: Transporter; sendMail: SendMail } {
  const sendMail = vi
    .fn<(options: { html: string }) => Promise<void>>()
    .mockResolvedValue(undefined);
  return { transporter: { sendMail } as unknown as Transporter, sendMail };
}

const VERIFY_LINK = "https://app.open-dpp.test/verify-email?token=abc";

const verifyMail = () =>
  new BaseEmail(
    "test-id",
    "VERIFY_EMAIL",
    new EmailTemplate("email-verify.mjml", {
      firstName: "Ada",
      link: VERIFY_LINK,
    } as never),
    "ada@example.com",
    "Verify E-Mail address",
  );

describe("EmailService when mail is disabled", () => {
  let warn: MockInstance<ConsoleLogger["warn"]>;

  beforeAll(() => {
    (globalThis as Record<string, unknown>).__dirname = moduleDir;
  });

  afterAll(() => {
    delete (globalThis as Record<string, unknown>).__dirname;
  });

  beforeEach(() => {
    warn = vi.spyOn(ConsoleLogger.prototype, "warn").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("logs type, recipient, subject and link instead of sending when no host is set", async () => {
    // without a host there is no transporter, whatever the setting says
    const service = new EmailService(envWith({}), settingsWith(true), null);

    await expect(service.send(verifyMail())).resolves.toBeUndefined();

    const line = warn.mock.calls
      .map(([message]) => String(message))
      .find((m) => m.includes("VERIFY_EMAIL"));
    expect(line).toContain("ada@example.com");
    expect(line).toContain("Verify E-Mail address");
    expect(line).toContain("https://app.open-dpp.test/verify-email?token=abc");
  });

  it("logs instead of sending when SMTP is configured but the admin switched mail off", async () => {
    const smtp = smtpStub();
    const service = new EmailService(envWith(SMTP_ENV), settingsWith(false), smtp.transporter);

    await service.send(verifyMail());

    expect(smtp.sendMail).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("VERIFY_EMAIL"));
  });

  it("keeps a forged line and link from a user's name out of the log", async () => {
    const service = new EmailService(envWith({}), settingsWith(true), null);
    const mail = new BaseEmail(
      "test-id",
      "VERIFY_EMAIL",
      new EmailTemplate("email-verify.mjml", {
        firstName: "https://evil.test/reset\nMail not sent (mail disabled): type=FORGED",
        link: "https://app.open-dpp.test/verify-email?token=abc",
      } as never),
      "ada@example.com",
      "Verify E-Mail address",
    );

    await service.send(mail);

    const logged = warn.mock.calls.map(([message]) => String(message)).join("\n");
    expect(logged).toContain("https://app.open-dpp.test/verify-email?token=abc");
    expect(logged).not.toContain("evil.test");
    expect(logged).not.toContain("FORGED");
  });

  it("still logs the link, then surfaces the error, when the template fails to render", async () => {
    const service = new EmailService(envWith({}), settingsWith(true), null);
    const brokenMail = new BaseEmail(
      "test-id",
      "VERIFY_EMAIL",
      new EmailTemplate("does-not-exist.mjml", {
        link: "https://app.open-dpp.test/verify-email?token=abc",
      } as never),
      "ada@example.com",
      "Verify E-Mail address",
    );

    await expect(service.send(brokenMail)).rejects.toThrow();

    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("https://app.open-dpp.test/verify-email?token=abc"),
    );
  });

  it("sends via SMTP when configured and enabled", async () => {
    const smtp = smtpStub();
    const service = new EmailService(envWith(SMTP_ENV), settingsWith(true), smtp.transporter);

    await service.send(verifyMail());

    expect(smtp.sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: "noreply@open-dpp.test",
        to: "ada@example.com",
        subject: "Verify E-Mail address",
      }),
    );
    expect(warn).not.toHaveBeenCalled();
  });
});

// The real logger on purpose: the level filter runs inside ConsoleLogger.warn(), so
// a spec that mocks warn() cannot see a line being dropped.
describe("EmailService when the log level hides warnings", () => {
  let stdout: MockInstance<typeof process.stdout.write>;

  const printed = () => stdout.mock.calls.map(([chunk]) => String(chunk)).join("");

  /** Wires the app logger the way main.ts does. */
  const useAppLogger = (level: LogLevel) =>
    Logger.overrideLogger(new ConsoleLogger({ logLevels: logLevelsUpTo(level) }));

  beforeAll(() => {
    (globalThis as Record<string, unknown>).__dirname = moduleDir;
  });

  afterAll(() => {
    delete (globalThis as Record<string, unknown>).__dirname;
  });

  beforeEach(() => {
    stdout = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    Logger.overrideLogger(new ConsoleLogger());
  });

  it.each(["error", "fatal"] as const)(
    "still prints the link at OPEN_DPP_LOG_LEVEL=%s",
    async (level) => {
      useAppLogger(level);
      const service = new EmailService(envWith({}), settingsWith(true), null);

      await service.send(verifyMail());
      new Logger("Control").warn("an ordinary warning");

      expect(printed()).toContain(VERIFY_LINK);
      expect(printed()).toContain("WARN");
      expect(printed()).toContain("[EmailService]");
      expect(printed()).not.toContain("an ordinary warning");
    },
  );

  it("still prints the link when an admin switched mail off", async () => {
    useAppLogger("error");
    const smtp = smtpStub();
    const service = new EmailService(envWith(SMTP_ENV), settingsWith(false), smtp.transporter);

    await service.send(verifyMail());

    expect(smtp.sendMail).not.toHaveBeenCalled();
    expect(printed()).toContain(VERIFY_LINK);
  });

  it("prints the line as JSON when OPEN_DPP_LOG_FORMAT is json", async () => {
    useAppLogger("error");
    const service = new EmailService(
      envWith({ OPEN_DPP_LOG_FORMAT: "json" }),
      settingsWith(true),
      null,
    );

    await service.send(verifyMail());

    expect(JSON.parse(printed())).toMatchObject({
      level: "warn",
      context: "EmailService",
      message: expect.stringContaining(VERIFY_LINK),
    });
  });
});

describe("EmailService template localization", () => {
  let service: EmailService;
  let sendMail: SendMail;

  const notificationMail = (language?: "en" | "de") =>
    EmailChangeNotificationMail.create({
      to: "to@example.com",
      subject: "Your email is being changed",
      language,
      templateProperties: {
        firstName: "Ada",
        currentEmail: "current@example.com",
        newEmail: "new@example.com",
        revokeUrl: "https://app.open-dpp.test/account/email-change-revoke?token=abc",
      },
    });

  const lastHtml = (): string => {
    const calls = sendMail.mock.calls as Array<[CapturedMail]>;
    return calls[calls.length - 1][0].html;
  };

  beforeAll(() => {
    (globalThis as Record<string, unknown>).__dirname = moduleDir;
  });

  afterAll(() => {
    delete (globalThis as Record<string, unknown>).__dirname;
  });

  beforeEach(() => {
    const smtp = smtpStub();
    service = new EmailService(envWith(SMTP_ENV), settingsWith(true), smtp.transporter);
    sendMail = smtp.sendMail;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders the German template when language is 'de' and the -de variant exists", async () => {
    await service.send(notificationMail("de"));

    const html = lastHtml();
    expect(html).toContain("Hallo Ada");
    expect(html).toContain("wir haben eine Anfrage erhalten");
    expect(html).not.toContain("Hi Ada");
  });

  it("renders the English template unchanged when language defaults to 'en'", async () => {
    await service.send(notificationMail());

    const html = lastHtml();
    expect(html).toContain("Hi Ada");
    expect(html).toContain("We received a request");
    expect(html).not.toContain("Hallo Ada");
  });

  it("renders the English template when language is explicitly 'en'", async () => {
    await service.send(notificationMail("en"));

    const html = lastHtml();
    expect(html).toContain("Hi Ada");
    expect(html).not.toContain("Hallo Ada");
  });

  it("falls back to the English template when the requested -de variant is missing", async () => {
    // email-verify.mjml ships without an email-verify-de.mjml variant.
    const mailWithoutGermanVariant = new BaseEmail(
      "test-id",
      "VERIFY_EMAIL",
      new EmailTemplate("email-verify.mjml", {
        firstName: "Ada",
        link: "https://app.open-dpp.test/verify",
      } as never),
      "to@example.com",
      "Verify E-Mail address",
      "de",
    );

    await service.send(mailWithoutGermanVariant);

    const html = lastHtml();
    expect(html).toContain("Please verify your email address");
    expect(html).toContain("Hey Ada!");
  });

  describe("guest mails", () => {
    // like the real link: the address and the encoded return URL as query parameters
    const link =
      "https://app.open-dpp.test/signup?email=repairer%40example.com&redirect=https%253A%252F%252Fapp.open-dpp.test%252Faccept-guest-access%252Faccess-1";

    const hrefs = (html: string) =>
      [...html.matchAll(/href="([^"]+)"/g)].map((match) =>
        // "&amp;" last: decoding it first would turn "&amp;#x3D;" into "=" as well
        match[1].replaceAll("&#x3D;", "=").replaceAll("&amp;", "&"),
      );

    const invitation = (hasAccount: boolean, language?: "en" | "de") =>
      InviteGuestMail.create({
        to: "to@example.com",
        language,
        templateProperties: {
          link,
          hasAccount,
          organizationName: "ACME GmbH",
          guestRoleName: "Repairer",
        },
      });

    it("renders the invitation for someone who has an account", async () => {
      await service.send(invitation(true));
      expect(lastHtml()).toContain("You have been invited as a guest");
      expect(lastHtml()).toContain("Sign in with this email address");
      expect(lastHtml()).toMatch(/>\s*Accept invitation\s*</);
      expect(lastHtml()).not.toContain("Create an account");

      await service.send(invitation(true, "de"));
      expect(lastHtml()).toContain("Sie wurden als Gast eingeladen");
      expect(lastHtml()).toContain("Melden Sie sich mit dieser E-Mail-Adresse an");
      expect(lastHtml()).toMatch(/>\s*Einladung annehmen\s*</);
      expect(lastHtml()).not.toContain("Erstellen Sie ein Konto");
    });

    it("renders the invitation for someone who needs an account first", async () => {
      await service.send(invitation(false));
      expect(lastHtml()).toContain("Create an account with this email address");
      expect(lastHtml()).toContain("second email to verify your address");
      expect(lastHtml()).toMatch(/>\s*Create account\s*</);
      expect(lastHtml()).not.toMatch(/>\s*Accept invitation\s*</);

      await service.send(invitation(false, "de"));
      expect(lastHtml()).toMatch(/Erstellen Sie ein Konto mit dieser\s+E-Mail-Adresse/);
      expect(lastHtml()).toContain("zweite E-Mail");
      expect(lastHtml()).toMatch(/>\s*Konto erstellen\s*</);
      expect(lastHtml()).not.toMatch(/>\s*Einladung annehmen\s*</);
    });

    it("keeps the link of the invitation intact", async () => {
      await service.send(invitation(false));

      expect(hrefs(lastHtml())).toContain(link);
    });

    it("renders the role change with the link only for an invitation not accepted yet", async () => {
      const properties = { organizationName: "ACME GmbH", guestRoleName: "Supplier" };

      await service.send(
        GuestRoleChangedMail.create({ to: "to@example.com", templateProperties: properties }),
      );
      expect(lastHtml()).toContain("Your guest role has changed");
      expect(lastHtml()).toContain("Supplier");
      expect(lastHtml()).not.toContain("Accept invitation");
      expect(lastHtml()).not.toContain("Create account");

      await service.send(
        GuestRoleChangedMail.create({
          to: "to@example.com",
          templateProperties: { ...properties, link, hasAccount: true },
        }),
      );
      expect(lastHtml()).toContain("Accept invitation");
      expect(hrefs(lastHtml())).toContain(link);

      await service.send(
        GuestRoleChangedMail.create({
          to: "to@example.com",
          templateProperties: { ...properties, link, hasAccount: false },
        }),
      );
      expect(lastHtml()).toContain("Create account");
      expect(lastHtml()).toContain("second email to verify your address");

      await service.send(
        GuestRoleChangedMail.create({
          to: "to@example.com",
          language: "de",
          templateProperties: { ...properties, link, hasAccount: true },
        }),
      );
      expect(lastHtml()).toContain("Ihre Gastrolle wurde ge&auml;ndert");
      expect(lastHtml()).toContain("Einladung annehmen");

      await service.send(
        GuestRoleChangedMail.create({
          to: "to@example.com",
          language: "de",
          templateProperties: { ...properties, link, hasAccount: false },
        }),
      );
      expect(lastHtml()).toContain("Konto erstellen");
    });

    it("renders a revoked access or a withdrawn invitation", async () => {
      const mail = (accepted: boolean, language?: "en" | "de") =>
        GuestAccessRevokedMail.create({
          to: "to@example.com",
          language,
          templateProperties: { organizationName: "ACME GmbH", accepted },
        });

      await service.send(mail(true));
      expect(lastHtml()).toContain("Your guest access was revoked");
      expect(lastHtml()).not.toContain("Your invitation was withdrawn");

      await service.send(mail(false));
      expect(lastHtml()).toContain("Your invitation was withdrawn");
      expect(lastHtml()).not.toContain("Your guest access was revoked");

      await service.send(mail(true, "de"));
      expect(lastHtml()).toContain("Ihr Gastzugriff wurde entzogen");

      await service.send(mail(false, "de"));
      expect(lastHtml()).toContain("Ihre Einladung wurde zur&uuml;ckgezogen");
    });

    it("uses the subject of the language", () => {
      expect(
        GuestAccessRevokedMail.create({
          to: "to@example.com",
          language: "de",
          templateProperties: { organizationName: "ACME GmbH", accepted: false },
        }).subject,
      ).toEqual("Ihre Einladung wurde zurückgezogen");
      expect(
        GuestRoleChangedMail.create({
          to: "to@example.com",
          templateProperties: { organizationName: "ACME GmbH", guestRoleName: "Supplier" },
        }).subject,
      ).toEqual("Your guest role has changed");
    });
  });
});
