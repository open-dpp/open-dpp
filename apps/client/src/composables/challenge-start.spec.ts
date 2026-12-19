import type {
  ChallengeAvailabilityDto,
  ChallengeUnavailableReasonDtoType,
  ConsentTextDto,
} from "@open-dpp/dto";
import { AxiosError } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import { useChallengeStart } from "./challenge-start.ts";

const mocks = vi.hoisted(() => ({
  getAvailability: vi.fn(),
  startSession: vi.fn(),
  getSession: vi.fn(),
  navigateTo: vi.fn(),
  locale: { value: "en-US" },
}));

vi.mock("../lib/api-client.ts", () => ({
  default: {
    dpp: {
      challengeMode: {
        getAvailability: mocks.getAvailability,
        startSession: mocks.startSession,
      },
    },
  },
}));
vi.mock("../auth-client.ts", () => ({ authClient: { getSession: mocks.getSession } }));
vi.mock("../lib/navigation.ts", () => ({ navigateTo: mocks.navigateTo }));
// Each text shows its key and the values filled into it, so a test can tell them apart.
vi.mock("vue-i18n", () => ({
  useI18n: () => ({
    t: (key: string, values?: Record<string, unknown>) =>
      values ? `${key} ${JSON.stringify(values)}` : key,
    locale: mocks.locale,
  }),
}));

function consent(language: string): ConsentTextDto {
  return {
    title: `Consent (${language})`,
    purpose: "To improve open-dpp.",
    items: [{ label: "Recorded", text: "What you do on the pages." }],
    privacyNotice: { label: "Privacy notice", url: "https://example.com/privacy" },
    checkbox: "I agree.",
  };
}

function availability(overrides: Partial<ChallengeAvailabilityDto> = {}): ChallengeAvailabilityDto {
  return {
    challengeId: "first-passport",
    title: { en: "Your first passport", de: "Ihr erster Produktpass" },
    startKind: "prepared-organization",
    availability: { available: true },
    consent: { en: consent("en"), de: consent("de") },
    runningSession: null,
    ...overrides,
  };
}

function unavailable(reason: ChallengeUnavailableReasonDtoType): ChallengeAvailabilityDto {
  return availability({ availability: { available: false, reason }, consent: null });
}

function httpError(status: number) {
  return new AxiosError("failed", undefined, undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: {} as never,
    data: {},
  });
}

const SETTINGS = "organizations.admin.instanceSettings.title";

async function loadedPage(dto: ChallengeAvailabilityDto = availability()) {
  mocks.getAvailability.mockResolvedValue({ data: dto });
  const page = useChallengeStart(dto.challengeId);
  await page.load();
  return page;
}

function fillIn(page: ReturnType<typeof useChallengeStart>) {
  page.name.value = "  Mara L. ";
  page.code.value = "k7mq 4xrt";
  page.consented.value = true;
}

describe("useChallengeStart", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("TZ", "Europe/Berlin");
    mocks.locale.value = "en-US";
    mocks.getSession.mockResolvedValue({ data: null });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe("loading", () => {
    it("asks whether the Challenge of the link can start", async () => {
      const page = await loadedPage();

      expect(mocks.getAvailability).toHaveBeenCalledExactlyOnceWith("first-passport");
      expect(page.answered.value).toBe(true);
      expect(page.title.value).toBe("Your first passport");
      expect(page.unavailable.value).toBeNull();
      expect(page.consentText.value?.title).toBe("Consent (en)");
    });

    it("says where the Participant starts", async () => {
      expect((await loadedPage()).whereYouStart.value).toBe("challengeMode.start.startsSignedIn");
      expect(
        (await loadedPage(availability({ challengeId: "onboarding", startKind: "before-sign-up" })))
          .whereYouStart.value,
      ).toBe("challengeMode.start.startsBeforeSignUp");
    });

    it("tells the waiting Participant that First Passport can take up to a minute", async () => {
      expect((await loadedPage()).busyHint.value).toBe("challengeMode.start.busy.long");
      expect(
        (await loadedPage(availability({ challengeId: "onboarding", startKind: "before-sign-up" })))
          .busyHint.value,
      ).toBe("challengeMode.start.busy.short");
    });
  });

  describe("language", () => {
    it("is the language of the user interface", async () => {
      mocks.locale.value = "de-DE";

      const page = await loadedPage();

      expect(page.language.value).toBe("de");
      expect(page.title.value).toBe("Ihr erster Produktpass");
      expect(page.consentText.value?.title).toBe("Consent (de)");
    });

    it("switches the user interface when the Participant chooses another", async () => {
      const page = await loadedPage();

      page.language.value = "de";

      expect(mocks.locale.value).toBe("de-DE");
      expect(page.language.value).toBe("de");
    });
  });

  describe("warnings", () => {
    it("warns of nothing while nobody is signed in and no session runs here", async () => {
      const page = await loadedPage();

      expect(page.warnings.value).toEqual([]);
    });

    it("names whoever is signed in in this browser", async () => {
      mocks.getSession.mockResolvedValue({
        data: { user: { firstName: "Max", lastName: "Mustermann", email: "max@example.com" } },
      });

      const page = await loadedPage();

      expect(page.warnings.value).toEqual([
        'challengeMode.start.signedIn {"name":"Max Mustermann"}',
      ]);
    });

    it("warns of nobody signed in, and logs why, when the session could not be read", async () => {
      const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
      mocks.getSession.mockResolvedValue({ data: null, error: { status: 500 } });

      const page = await loadedPage();

      expect(page.warnings.value).toEqual([]);
      expect(consoleError).toHaveBeenCalled();
    });

    it("names a signed-in User without a name by the email address", async () => {
      mocks.getSession.mockResolvedValue({
        data: { user: { firstName: "", lastName: "", email: "max@example.com" } },
      });

      const page = await loadedPage();

      expect(page.warnings.value).toEqual([
        'challengeMode.start.signedIn {"name":"max@example.com"}',
      ]);
    });

    it("names a Challenge Session already running in this browser, with its local start time", async () => {
      const page = await loadedPage(
        availability({
          runningSession: {
            challengeId: "onboarding",
            title: { en: "Getting started", de: "Der Einstieg" },
            startedAt: "2027-03-01T09:05:00.000Z",
          },
        }),
      );

      expect(page.warnings.value).toEqual([
        'challengeMode.start.running {"title":"Getting started","time":"10:05 AM"}',
      ]);
      expect(page.hasRunningSession.value).toBe(true);
    });
  });

  describe("a Challenge that can't start", () => {
    it.each([
      [
        "challenge-mode-off",
        `{"settings":"${SETTINGS}","setting":"organizations.admin.instanceSettings.challengeModeEnabled.title","title":"Your first passport"}`,
      ],
      [
        "sign-up-closed",
        `{"settings":"${SETTINGS}","setting":"organizations.admin.instanceSettings.signupEnabled.title","title":"Your first passport"}`,
      ],
      [
        "organization-creation-closed",
        `{"settings":"${SETTINGS}","setting":"organizations.admin.instanceSettings.organizationCreationEnabled.title","title":"Your first passport"}`,
      ],
      [
        "recording-not-set-up",
        `{"settings":"${SETTINGS}","setting":"","title":"Your first passport"}`,
      ],
    ] as const)("tells the interviewer why: %s", async (reason, values) => {
      const page = await loadedPage(unavailable(reason));

      expect(page.unavailable.value).toEqual({
        title: "challengeMode.start.unavailable.title",
        note: `challengeMode.start.unavailable.reasons.${reason} ${values}`,
      });
    });

    it("has its own title for a link that leads to no Challenge", async () => {
      const page = await loadedPage({
        ...unavailable("unknown-challenge"),
        challengeId: "no-such-challenge",
        title: null,
        startKind: null,
      });

      expect(page.unavailable.value).toEqual({
        title: "challengeMode.start.unavailable.unknownTitle",
        note: `challengeMode.start.unavailable.reasons.unknown-challenge {"settings":"${SETTINGS}","setting":"","title":""}`,
      });
    });

    it("can't start, without a note, when the answer did not arrive", async () => {
      const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
      mocks.getAvailability.mockRejectedValue(new Error("offline"));
      const page = useChallengeStart("first-passport");

      await page.load();

      expect(page.answered.value).toBe(true);
      expect(page.unavailable.value).toEqual({
        title: "challengeMode.start.unavailable.title",
        note: null,
      });
      expect(consoleError).toHaveBeenCalled();
    });
  });

  describe("checking the form", () => {
    it("shows no error before the first try", async () => {
      const page = await loadedPage();

      expect(page.errors.value).toEqual({ name: null, code: null, consent: null });
    });

    it("shows each missing piece after a try, and sends nothing", async () => {
      const page = await loadedPage();

      await page.start();

      expect(page.errors.value).toEqual({
        name: "challengeMode.start.name.required",
        code: "challengeMode.start.code.format",
        consent: "challengeMode.start.consentRequired",
      });
      expect(mocks.startSession).not.toHaveBeenCalled();
    });

    it("refuses a name of only spaces", async () => {
      const page = await loadedPage();
      fillIn(page);
      page.name.value = "   ";

      await page.start();

      expect(page.errors.value.name).toBe("challengeMode.start.name.required");
    });

    it("refuses a name over 60 characters, after trimming", async () => {
      const page = await loadedPage();
      fillIn(page);
      page.name.value = "x".repeat(61);

      await page.start();

      expect(page.errors.value.name).toBe("challengeMode.start.name.tooLong");
      expect(mocks.startSession).not.toHaveBeenCalled();
    });

    it("accepts 60 characters with spaces around them", async () => {
      mocks.startSession.mockResolvedValue({ data: { landing: { kind: "sign-in" } } });
      const page = await loadedPage();
      fillIn(page);
      page.name.value = ` ${"x".repeat(60)} `;

      await page.start();

      expect(page.errors.value.name).toBeNull();
      expect(mocks.startSession).toHaveBeenCalledOnce();
    });

    it("shows the code as it is printed while it is typed", async () => {
      const page = await loadedPage();

      page.code.value = "k7mq 4x";

      expect(page.code.value).toBe("K7MQ-4X");
    });

    it("refuses a code with fewer than 8 characters", async () => {
      const page = await loadedPage();
      fillIn(page);
      page.code.value = "K7MQ-4XR";

      await page.start();

      expect(page.errors.value.code).toBe("challengeMode.start.code.format");
      expect(mocks.startSession).not.toHaveBeenCalled();
    });
  });

  describe("starting", () => {
    it("sends the trimmed name, the code, the consent and the session's language", async () => {
      mocks.locale.value = "de-DE";
      mocks.startSession.mockResolvedValue({ data: { landing: { kind: "sign-in" } } });
      const page = await loadedPage(availability({ challengeId: "onboarding" }));
      fillIn(page);

      await page.start();

      expect(mocks.startSession).toHaveBeenCalledExactlyOnceWith({
        challengeId: "onboarding",
        participantName: "Mara L.",
        accessCode: "K7MQ-4XRT",
        consent: true,
        language: "de",
      });
    });

    it("opens the landing page as a new page load and stays busy until it does", async () => {
      mocks.startSession.mockResolvedValue({
        data: { landing: { kind: "passports", organizationId: "org-1" } },
      });
      const page = await loadedPage();
      fillIn(page);

      await page.start();

      expect(mocks.navigateTo).toHaveBeenCalledExactlyOnceWith("/organizations/org-1/passports");
      expect(page.busy.value).toBe(true);
    });

    it("is busy while the start runs, and ignores a second start meanwhile", async () => {
      const answer = ref<(value: unknown) => void>();
      mocks.startSession.mockReturnValue(
        new Promise((resolve) => {
          answer.value = resolve;
        }),
      );
      const page = await loadedPage();
      fillIn(page);

      const first = page.start();
      await page.start();

      expect(page.busy.value).toBe(true);
      expect(mocks.startSession).toHaveBeenCalledOnce();
      answer.value?.({ data: { landing: { kind: "sign-in" } } });
      await first;
    });

    it("shows a code that is not valid under the code, until the code changes", async () => {
      mocks.startSession.mockRejectedValue(httpError(403));
      const page = await loadedPage();
      fillIn(page);

      await page.start();

      expect(page.busy.value).toBe(false);
      expect(page.codeRejected.value).toBe(true);
      expect(page.errors.value.code).toBe("challengeMode.start.code.invalid");
      expect(page.failure.value).toBeNull();
      expect(page.name.value).toBe("  Mara L. ");
      expect(page.consented.value).toBe(true);

      page.code.value = "K7MQ-4XRT ";

      expect(page.errors.value.code).toBe("challengeMode.start.code.invalid");

      page.code.value = "K7MQ-4XRZ";

      expect(page.errors.value.code).toBeNull();
      expect(page.codeRejected.value).toBe(false);
    });

    it.each([
      [503, "challengeMode.start.failed"],
      [429, "challengeMode.start.throttled"],
    ])("shows the answer %i above the button, until the next try", async (status, message) => {
      mocks.startSession.mockRejectedValueOnce(httpError(status));
      const page = await loadedPage();
      fillIn(page);

      await page.start();

      expect(page.failure.value).toBe(message);
      expect(page.errors.value).toEqual({ name: null, code: null, consent: null });
      expect(page.code.value).toBe("K7MQ-4XRT");

      mocks.startSession.mockReturnValue(new Promise(() => {}));
      void page.start();

      expect(page.failure.value).toBeNull();
    });

    it("shows a failed preparation for an answer it does not expect, and logs it", async () => {
      const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
      mocks.startSession.mockRejectedValue(new Error("network down"));
      const page = await loadedPage();
      fillIn(page);

      await page.start();

      expect(page.failure.value).toBe("challengeMode.start.failed");
      expect(consoleError).toHaveBeenCalled();
    });

    it.each([404, 409])(
      "asks again whether the Challenge can start when the start answers %i, staying busy meanwhile",
      async (status) => {
        mocks.startSession.mockRejectedValue(httpError(status));
        const page = await loadedPage();
        let answer: (value: unknown) => void = () => {};
        mocks.getAvailability.mockReturnValue(new Promise((resolve) => (answer = resolve)));
        fillIn(page);

        const starting = page.start();
        await vi.waitFor(() => expect(mocks.getAvailability).toHaveBeenCalledTimes(2));

        expect(page.busy.value).toBe(true);
        expect(page.failure.value).toBeNull();

        answer({ data: unavailable("challenge-mode-off") });
        await starting;

        expect(page.busy.value).toBe(false);
        expect(page.unavailable.value?.title).toBe("challengeMode.start.unavailable.title");
        expect(page.failure.value).toBeNull();
      },
    );

    it("shows a failed preparation when the Challenge can still start after a 409", async () => {
      mocks.startSession.mockRejectedValue(httpError(409));
      const page = await loadedPage();
      fillIn(page);

      await page.start();

      expect(mocks.getAvailability).toHaveBeenCalledTimes(2);
      expect(page.unavailable.value).toBeNull();
      expect(page.failure.value).toBe("challengeMode.start.failed");
    });
  });

  describe("focus", () => {
    it("asks for none before a start", async () => {
      expect((await loadedPage()).focus.value).toBeNull();
    });

    it("is on the wait while the start runs", async () => {
      mocks.startSession.mockReturnValue(new Promise(() => {}));
      const page = await loadedPage();
      fillIn(page);

      void page.start();

      expect(page.focus.value).toBe("wait");
    });

    it.each([
      [403, "code"],
      [503, "retry"],
      [429, "retry"],
    ] as const)("goes where the answer %i concerns: %s", async (status, focus) => {
      mocks.startSession.mockRejectedValue(httpError(status));
      const page = await loadedPage();
      fillIn(page);

      await page.start();

      expect(page.focus.value).toBe(focus);
    });

    it("goes to the card when the Challenge can no longer start", async () => {
      mocks.startSession.mockRejectedValue(httpError(404));
      const page = await loadedPage();
      mocks.getAvailability.mockResolvedValue({ data: unavailable("challenge-mode-off") });
      fillIn(page);

      await page.start();

      expect(page.focus.value).toBe("card");
    });

    it("stays where it is when the form refuses to send", async () => {
      const page = await loadedPage();

      await page.start();

      expect(page.focus.value).toBeNull();
    });
  });
});
