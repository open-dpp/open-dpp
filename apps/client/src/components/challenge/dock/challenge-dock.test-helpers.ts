import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import PrimeVue from "primevue/config";
import ConfirmationService from "primevue/confirmationservice";
import Tooltip from "primevue/tooltip";
import { afterEach, beforeEach, type Mock, vi } from "vitest";
import { createI18n } from "vue-i18n";
import { createMemoryHistory, createRouter, type RouteMeta } from "vue-router";
import { CHALLENGE_POLL_INTERVAL_MS } from "../../../composables/challenge-session-polling.ts";
import deDE from "../../../translations/de-DE.json";
import enUS from "../../../translations/en-US.json";
import ChallengeDock from "./ChallengeDock.vue";

/** The API client's Challenge Mode calls the dock makes. */
const CHALLENGE_MODE_CALLS = [
  "getProgress",
  "markTaskDone",
  "giveUpTask",
  "rateTask",
  "moveClock",
  "withdrawCurrentSession",
  "closeCurrentSession",
  "uploadReplayBatch",
] as const;
export type ChallengeModeMocks = Record<(typeof CHALLENGE_MODE_CALLS)[number], Mock>;

/** Real time in every dock spec: fake timers from this moment on. */
export const NOW = new Date("2026-12-21T10:00:00.000Z");

interface DockPage {
  path?: string;
  locale?: string;
  /** The frame of the page: the back office, a public passport, or the sign-in pages. */
  layout?: RouteMeta["layout"];
}

/** Mounts the dock as the app does, on a page of the given frame. */
async function mountDock({ path = "/passports", locale = "en-US", layout = "default" }: DockPage) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/:rest(.*)*", component: { render: () => null }, meta: { layout } }],
  });
  await router.push(path);
  const wrapper: VueWrapper = mount(ChallengeDock, {
    attachTo: document.body,
    global: {
      plugins: [
        PrimeVue,
        ConfirmationService,
        router,
        createI18n({
          legacy: false,
          locale,
          fallbackLocale: "en",
          messages: { en: enUS, de: deDE },
        }),
      ],
      directives: { tooltip: Tooltip },
    },
  });
  await flushPromises();
  return { wrapper, router };
}

/**
 * Sets up a dock spec: a fresh Pinia, fake timers that leave `setImmediate` to `flushPromises`, a
 * fresh mock for every API call (put into `challengeMode`, the object the spec's `vi.mock` of the
 * API client hands out) and clean storage afterwards. Returns the mounted dock's parts.
 */
export function useDockSpec(challengeMode: Record<string, unknown>) {
  let mounted: VueWrapper | undefined;
  const api = challengeMode as ChallengeModeMocks;

  beforeEach(() => {
    setActivePinia(createPinia());
    vi.useFakeTimers({
      toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"],
      now: NOW,
    });
    for (const call of CHALLENGE_MODE_CALLS) {
      challengeMode[call] = vi.fn();
    }
    // the dock records while a session runs: its batches are stored
    api.uploadReplayBatch.mockResolvedValue({ status: 204 });
  });

  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    vi.useRealTimers();
    localStorage.clear();
    // the dock's recorder keeps this tab's id there
    sessionStorage.clear();
  });

  const wrapper = () => {
    if (!mounted) throw new Error("Open the dock first");
    return mounted;
  };
  const sheet = () => wrapper().get('[data-testid="challenge-dock-sheet"]');

  return {
    api,
    async openDock(page: DockPage = {}) {
      mounted?.unmount();
      const opened = await mountDock(page);
      mounted = opened.wrapper;
      return opened;
    },
    wrapper,
    dock: () => wrapper().find('[data-testid="challenge-dock"]'),
    bar: () => wrapper().get('[data-testid="challenge-dock-bar"]'),
    sheet,
    toggle: () => wrapper().get('[data-testid="challenge-dock-toggle"]'),
    /** A button in the sheet, by its text or its accessible name. */
    buttonNamed(name: string) {
      const found = sheet()
        .findAll("button")
        .find((button) => button.text() === name || button.attributes("aria-label") === name);
      if (!found) throw new Error(`No button named ${name} in ${sheet().text()}`);
      return found;
    },
    /** Lets the next poll happen, 2 seconds on. */
    async nextPoll() {
      await vi.advanceTimersByTimeAsync(CHALLENGE_POLL_INTERVAL_MS);
      await flushPromises();
    },
  };
}
