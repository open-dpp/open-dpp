import type {
  ChallengeAvailabilityDto,
  ChallengeUnavailableReasonDtoType,
  ConsentTextDto,
} from "@open-dpp/dto";
import type { VueWrapper } from "@vue/test-utils";
import { flushPromises, mount } from "@vue/test-utils";
import { AxiosError } from "axios";
import { createPinia, setActivePinia } from "pinia";
import PrimeVue from "primevue/config";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";
import { createMemoryHistory, createRouter } from "vue-router";
import deDE from "../../translations/de-DE.json";
import enUS from "../../translations/en-US.json";

const mocks = vi.hoisted(() => ({
  getAvailability: vi.fn(),
  startSession: vi.fn(),
  getSession: vi.fn(),
  navigateTo: vi.fn(),
}));

vi.mock("../../lib/api-client.ts", () => ({
  default: {
    dpp: {
      challengeMode: {
        getAvailability: mocks.getAvailability,
        startSession: mocks.startSession,
      },
    },
  },
}));
vi.mock("../../auth-client.ts", () => ({ authClient: { getSession: mocks.getSession } }));
vi.mock("../../lib/navigation.ts", () => ({ navigateTo: mocks.navigateTo }));

import ChallengeStartView from "./ChallengeStartView.vue";

function consent(language: "en" | "de"): ConsentTextDto {
  return language === "en"
    ? {
        title: "Consent to recording",
        purpose: "Nordwerk GmbH records this session to improve open-dpp.",
        items: [
          { label: "Recorded", text: "What you do on the pages." },
          { label: "Deleted after 90 days at the latest", text: "Or sooner on request." },
        ],
        privacyNotice: {
          label: "Privacy notice for this session",
          url: "https://example.com/privacy",
        },
        checkbox: "I agree to the recording of this session.",
      }
    : {
        title: "Einwilligung in die Aufzeichnung",
        purpose: "Die Nordwerk GmbH zeichnet diese Sitzung auf.",
        items: [{ label: "Aufgezeichnet", text: "Was Sie auf den Seiten tun." }],
        privacyNotice: {
          label: "Datenschutzhinweise zu dieser Sitzung",
          url: "https://example.com/datenschutz",
        },
        checkbox: "Ich willige in die Aufzeichnung dieser Sitzung ein.",
      };
}

function firstPassport(
  overrides: Partial<ChallengeAvailabilityDto> = {},
): ChallengeAvailabilityDto {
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

function onboarding(overrides: Partial<ChallengeAvailabilityDto> = {}): ChallengeAvailabilityDto {
  return firstPassport({
    challengeId: "onboarding",
    title: { en: "Getting started", de: "Der Einstieg" },
    startKind: "before-sign-up",
    ...overrides,
  });
}

function unavailable(
  dto: ChallengeAvailabilityDto,
  reason: ChallengeUnavailableReasonDtoType,
): ChallengeAvailabilityDto {
  return { ...dto, availability: { available: false, reason }, consent: null };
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

describe("ChallengeStartView", () => {
  let wrapper: VueWrapper;

  beforeEach(() => {
    setActivePinia(createPinia());
    vi.stubEnv("TZ", "Europe/Berlin");
    mocks.getSession.mockResolvedValue({ data: null });
  });

  afterEach(() => {
    wrapper?.unmount();
    vi.resetAllMocks();
    vi.unstubAllEnvs();
  });

  async function openPage(dto: ChallengeAvailabilityDto, locale = "en-US") {
    mocks.getAvailability.mockResolvedValue({ data: dto });
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: "/challenge/:slug", component: ChallengeStartView, props: true },
        { path: "/", component: { template: "<div />" } },
      ],
    });
    await router.push(`/challenge/${dto.challengeId}`);
    wrapper = mount(ChallengeStartView, {
      props: { slug: dto.challengeId },
      attachTo: document.body,
      global: {
        plugins: [
          router,
          PrimeVue,
          createI18n({
            legacy: false,
            locale,
            fallbackLocale: "en",
            messages: { en: enUS, de: deDE },
          }),
        ],
      },
    });
    await flushPromises();
  }

  const field = (id: string) => wrapper.get(`#${id}`);
  const startButton = () => wrapper.get('[data-testid="challenge-start"]');
  const fieldError = (id: string) => wrapper.find(`[data-testid="${id}-error"]`);
  const failureMessage = () => wrapper.find('[data-testid="challenge-start-failure"]');

  async function fillIn() {
    await field("challenge-name").setValue("Mara L.");
    await field("challenge-code").setValue("k7mq4xrt");
    await field("challenge-consent").setValue(true);
  }

  async function submit() {
    await wrapper.get("form").trigger("submit");
    await flushPromises();
  }

  describe("a Challenge that can start", () => {
    it("shows the card of the decided texts in English", async () => {
      await openPage(firstPassport());

      const text = wrapper.text();
      expect(text).toContain("Usability session");
      expect(wrapper.get("h1").text()).toBe("Your first passport");
      expect(text).toContain(
        "In this session you try out open-dpp with a few tasks while your interviewer watches. We are testing open-dpp, not you: whatever is hard to do is exactly what we want to find.",
      );
      expect(text).toContain(
        "You start signed in, in an organization prepared for this session. Once you start, your tasks appear one at a time in the task panel at the bottom of the page. The session ends after the last task, or after 3 hours at the latest.",
      );
      expect(wrapper.get('label[for="challenge-name"]').text()).toBe("Your name");
      expect(text).toContain("Any name or alias will do.");
      expect(wrapper.get('label[for="challenge-code"]').text()).toBe("Access code");
      expect(field("challenge-code").attributes("placeholder")).toBe("XXXX-XXXX");
      expect(text).toContain("8 characters, like K7MQ-4XRT");
      expect(startButton().text()).toBe("Start session");
      expect(wrapper.find('[role="status"]').exists()).toBe(false);
    });

    it("shows the consent text in full above its checkbox", async () => {
      await openPage(firstPassport());

      const consentText = wrapper.get('[data-testid="challenge-consent-text"]');
      expect(consentText.get("h2").text()).toBe("Consent to recording");
      expect(consentText.text()).toContain("Nordwerk GmbH records this session");
      expect(consentText.findAll("li").map((item) => item.text())).toEqual([
        "Recorded: What you do on the pages.",
        "Deleted after 90 days at the latest: Or sooner on request.",
      ]);
      const notice = consentText.get("a");
      expect(notice.text()).toBe("Privacy notice for this session");
      expect(notice.attributes("href")).toBe("https://example.com/privacy");
      expect(notice.attributes("target")).toBe("_blank");
      expect(wrapper.get('label[for="challenge-consent"]').text()).toBe(
        "I agree to the recording of this session.",
      );
      const checkbox = field("challenge-consent").element as HTMLInputElement;
      expect(checkbox.checked).toBe(false);
    });

    it("says that Onboarding starts as someone new", async () => {
      await openPage(onboarding());

      expect(wrapper.get("h1").text()).toBe("Getting started");
      expect(wrapper.text()).toContain("You start as someone who has never used open-dpp.");
    });

    it("switches every text to German with the language switch", async () => {
      await openPage(firstPassport());

      await wrapper.get('[aria-label="Language / Sprache"]').findAll("button")[1]!.trigger("click");
      await flushPromises();

      const text = wrapper.text();
      expect(text).toContain("Usability-Sitzung");
      expect(wrapper.get("h1").text()).toBe("Ihr erster Produktpass");
      expect(text).toContain(
        "Sie beginnen angemeldet, in einer für diese Sitzung vorbereiteten Organisation.",
      );
      expect(wrapper.get('label[for="challenge-name"]').text()).toBe("Ihr Name");
      expect(wrapper.get('label[for="challenge-code"]').text()).toBe("Zugangscode");
      expect(text).toContain("8 Zeichen, zum Beispiel K7MQ-4XRT");
      expect(wrapper.get('[data-testid="challenge-consent-text"] h2').text()).toBe(
        "Einwilligung in die Aufzeichnung",
      );
      expect(startButton().text()).toBe("Sitzung starten");
    });
  });

  describe("the form", () => {
    it("shows each error under its field after the first try, and sends nothing", async () => {
      await openPage(firstPassport());

      expect(fieldError("challenge-name").exists()).toBe(false);
      await submit();

      expect(fieldError("challenge-name").text()).toBe("Please enter a name.");
      expect(fieldError("challenge-code").text()).toBe(
        "An access code has 8 characters, like K7MQ-4XRT.",
      );
      expect(fieldError("challenge-consent").text()).toBe(
        "The session can only start with your consent to the recording.",
      );
      expect(mocks.startSession).not.toHaveBeenCalled();
    });

    it("shows the errors in German", async () => {
      await openPage(firstPassport(), "de-DE");

      await field("challenge-name").setValue("x".repeat(61));
      await submit();

      expect(fieldError("challenge-name").text()).toBe("Bitte höchstens 60 Zeichen.");
      expect(fieldError("challenge-code").text()).toBe(
        "Ein Zugangscode hat 8 Zeichen, zum Beispiel K7MQ-4XRT.",
      );
      expect(fieldError("challenge-consent").text()).toBe(
        "Die Sitzung kann nur mit Ihrer Einwilligung in die Aufzeichnung starten.",
      );
    });

    it("shows the code as it is printed while it is typed", async () => {
      await openPage(firstPassport());

      await field("challenge-code").setValue("k7 mq4x");

      expect((field("challenge-code").element as HTMLInputElement).value).toBe("K7MQ-4X");
    });
  });

  describe("starting", () => {
    it("waits with the fields locked and the focus on the wait, then opens the landing page", async () => {
      let answer: (value: unknown) => void = () => {};
      mocks.startSession.mockReturnValue(new Promise((resolve) => (answer = resolve)));
      await openPage(firstPassport());
      await fillIn();

      await submit();

      const wait = wrapper.get('[role="status"]');
      expect(wait.attributes("aria-live")).toBe("polite");
      expect(wait.text()).toContain("Preparing your session …");
      expect(wait.text()).toContain("This can take up to a minute. Please keep this page open.");
      expect(document.activeElement).toBe(wait.element);
      expect(wrapper.find('[data-testid="challenge-start"]').exists()).toBe(false);
      expect(field("challenge-name").attributes("disabled")).toBeDefined();
      expect(field("challenge-code").attributes("disabled")).toBeDefined();

      answer({ data: { landing: { kind: "passports", organizationId: "org-1" } } });
      await flushPromises();

      expect(mocks.navigateTo).toHaveBeenCalledExactlyOnceWith("/organizations/org-1/passports");
      expect(wrapper.find('[role="status"]').exists()).toBe(true);
    });

    it("asks only to keep the page open for Onboarding, and lands on the sign-in page", async () => {
      let answer: (value: unknown) => void = () => {};
      mocks.startSession.mockReturnValue(new Promise((resolve) => (answer = resolve)));
      await openPage(onboarding());
      await fillIn();

      await submit();

      const wait = wrapper.get('[role="status"]');
      expect(wait.text()).toContain("Please keep this page open.");
      expect(wait.text()).not.toContain("up to a minute");
      answer({ data: { landing: { kind: "sign-in" } } });
      await flushPromises();
      expect(mocks.navigateTo).toHaveBeenCalledExactlyOnceWith("/signin");
    });

    it("shows a code that is not valid under the code field, until the code changes", async () => {
      mocks.startSession.mockRejectedValue(httpError(403));
      await openPage(firstPassport());
      await fillIn();

      await submit();

      expect(fieldError("challenge-code").text()).toBe("This code is not valid.");
      expect(document.activeElement).toBe(field("challenge-code").element);
      expect(failureMessage().exists()).toBe(false);
      expect((field("challenge-name").element as HTMLInputElement).value).toBe("Mara L.");

      await field("challenge-code").setValue("K7MQ-4XRZ");

      expect(fieldError("challenge-code").exists()).toBe(false);
    });

    it("shows the code not valid in German", async () => {
      mocks.startSession.mockRejectedValue(httpError(403));
      await openPage(firstPassport(), "de-DE");
      await fillIn();

      await submit();

      expect(fieldError("challenge-code").text()).toBe("Dieser Code ist nicht gültig.");
    });

    it.each([
      [503, "The session could not be prepared. Your access code still works: please try again."],
      [429, "Too many attempts from this network. Please wait a minute, then try again."],
      [400, "The session could not be prepared. Your access code still works: please try again."],
    ])(
      "shows the answer %i above the button, which then reads Try again",
      async (status, message) => {
        mocks.startSession.mockRejectedValue(httpError(status));
        await openPage(firstPassport());
        await fillIn();

        await submit();

        expect(failureMessage().text()).toBe(message);
        expect(startButton().text()).toBe("Try again");
        expect(document.activeElement).toBe(startButton().element);
        expect((field("challenge-code").element as HTMLInputElement).value).toBe("K7MQ-4XRT");
        expect((field("challenge-consent").element as HTMLInputElement).checked).toBe(true);
      },
    );

    it.each([
      [404, "challenge-mode-off"],
      [409, "recording-not-set-up"],
    ] as const)(
      "shows the card of a Challenge that can no longer start when the start answers %i, focused",
      async (status, reason) => {
        mocks.startSession.mockRejectedValue(httpError(status));
        await openPage(firstPassport());
        await fillIn();
        mocks.getAvailability.mockResolvedValue({ data: unavailable(firstPassport(), reason) });

        await submit();

        expect(wrapper.find("form").exists()).toBe(false);
        expect(failureMessage().exists()).toBe(false);
        expect(wrapper.get("h1").text()).toBe("This session can't start");
        expect(document.activeElement).toBe(wrapper.get("h1").element);
      },
    );
  });

  describe("warnings", () => {
    it("shows no warning while nobody is signed in and no session runs here", async () => {
      await openPage(firstPassport());

      expect(wrapper.find('[data-testid="challenge-start-warnings"]').exists()).toBe(false);
    });

    it("warns that starting signs out whoever is signed in and ends the running session", async () => {
      mocks.getSession.mockResolvedValue({
        data: { user: { firstName: "Max", lastName: "Mustermann", email: "max@example.com" } },
      });
      await openPage(
        firstPassport({
          runningSession: {
            challengeId: "onboarding",
            title: { en: "Getting started", de: "Der Einstieg" },
            startedAt: "2027-03-01T09:05:00.000Z",
          },
        }),
        "de-DE",
      );

      const warnings = wrapper.get('[data-testid="challenge-start-warnings"]');
      expect(warnings.text()).toContain(
        "Sie sind als Max Mustermann angemeldet. Der Start meldet Sie in diesem Browser ab.",
      );
      expect(warnings.text()).toContain(
        "In diesem Browser läuft bereits eine Sitzung: Der Einstieg, gestartet um 10:05. Der Start beendet sie.",
      );
      const back = warnings.get("a");
      expect(back.text()).toBe("Zurück zur laufenden Sitzung");
      expect(back.attributes("href")).toBe("/");
    });
  });

  describe("a Challenge that can't start", () => {
    it.each([
      [
        "challenge-mode-off",
        firstPassport(),
        "Challenge Mode is switched off on this instance. An instance admin switches it on under Instance Settings, “Challenge Mode enabled”.",
      ],
      [
        "recording-not-set-up",
        firstPassport(),
        "Recording isn't set up yet: the name of whoever records and the link to their privacy notice are missing under Instance Settings.",
      ],
      [
        "sign-up-closed",
        onboarding(),
        "“Getting started” needs sign-up, which is switched off on this instance (Instance Settings, “Public signup enabled”). Switch it on, or run “Your first passport” instead.",
      ],
      [
        "organization-creation-closed",
        onboarding(),
        "“Getting started” needs every user to be able to create an organization, which is switched off on this instance (Instance Settings, “Public creation of organizations enabled”). Switch it on, or run “Your first passport” instead.",
      ],
    ] as const)(
      "names the reason %s for the interviewer, without a form",
      async (reason, dto, note) => {
        await openPage(unavailable(dto, reason));

        expect(wrapper.find("form").exists()).toBe(false);
        expect(wrapper.get("h1").text()).toBe("This session can't start");
        expect(wrapper.text()).toContain("Please let your interviewer know.");
        const forInterviewer = wrapper.get('[data-testid="challenge-interviewer-note"]');
        expect(forInterviewer.text()).toContain("For your interviewer");
        expect(forInterviewer.text()).toContain(note);
      },
    );

    it("names the reason in German", async () => {
      await openPage(unavailable(onboarding(), "sign-up-closed"), "de-DE");

      expect(wrapper.get("h1").text()).toBe("Diese Sitzung kann nicht starten");
      expect(wrapper.text()).toContain(
        "Bitte sagen Sie Ihrer Interviewerin oder Ihrem Interviewer Bescheid.",
      );
      const forInterviewer = wrapper.get('[data-testid="challenge-interviewer-note"]');
      expect(forInterviewer.text()).toContain("Für Ihre Interviewerin oder Ihren Interviewer");
      expect(forInterviewer.text()).toContain(
        "„Der Einstieg“ braucht die Registrierung, die auf dieser Instanz ausgeschaltet ist (Instanz-Einstellungen, „Öffentliche Registrierung aktiviert“). Schalten Sie sie ein, oder führen Sie stattdessen „Ihr erster Produktpass“ durch.",
      );
    });

    it("has its own title for a link that leads to no Challenge, and lists both links", async () => {
      await openPage({
        ...unavailable(firstPassport(), "unknown-challenge"),
        challengeId: "no-such-challenge",
        title: null,
        startKind: null,
      });

      expect(wrapper.get("h1").text()).toBe("This link doesn't lead to a session");
      expect(wrapper.get('[data-testid="challenge-interviewer-note"]').text()).toContain(
        "There is no challenge at this address. This instance offers /challenge/onboarding and /challenge/first-passport.",
      );
    });

    it("can't start, without a note, when the page could not ask", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      mocks.getAvailability.mockRejectedValue(new Error("offline"));
      const router = createRouter({
        history: createMemoryHistory(),
        routes: [{ path: "/challenge/:slug", component: ChallengeStartView, props: true }],
      });
      await router.push("/challenge/first-passport");
      wrapper = mount(ChallengeStartView, {
        props: { slug: "first-passport" },
        global: {
          plugins: [
            router,
            PrimeVue,
            createI18n({ legacy: false, locale: "en-US", messages: { en: enUS } }),
          ],
        },
      });
      await flushPromises();

      expect(wrapper.get("h1").text()).toBe("This session can't start");
      expect(wrapper.find('[data-testid="challenge-interviewer-note"]').exists()).toBe(false);
    });
  });
});
