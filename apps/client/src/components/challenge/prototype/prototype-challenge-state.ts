// PROTOTYPE (wayfinder #1420, map #1413). Throwaway stub of a Challenge Session's panel state.
// It lives in localStorage under PROTOTYPE_STORAGE_KEY only so that the public passport page,
// which opens in a new tab, shows the same state; nothing talks to the backend.
import { computed, ref, watch } from "vue";
import { i18n } from "../../../translations/i18n.ts";
import {
  type PrototypeChallengeId,
  type PrototypeLabelKey,
  type PrototypeLang,
  PROTOTYPE_CHALLENGES,
  PROTOTYPE_LABELS,
} from "./prototype-challenge-data.ts";

export const PROTOTYPE_STORAGE_KEY = "PROTOTYPE-challenge-panel-wipe-me";
export const PROTOTYPE_VARIANTS = ["A", "B", "C", "D"] as const;
export type PrototypeVariant = (typeof PROTOTYPE_VARIANTS)[number];
export const PROTOTYPE_VARIANT_NAMES: Record<PrototypeVariant, string> = {
  A: "Dock at the bottom edge",
  B: "Corner card",
  C: "Rail on the right",
  D: "In the top bar",
};

export interface PrototypeRating {
  score: number | null;
  comment: string;
}

export interface PrototypeOutcome {
  state: "done" | "given-up";
  // undefined: still waiting for the rating; null: skipped
  rating?: PrototypeRating | null;
}

export interface PrototypeState {
  active: boolean;
  variant: PrototypeVariant;
  challengeId: PrototypeChallengeId;
  lang: PrototypeLang | "app";
  outcomes: PrototypeOutcome[];
  expanded: boolean;
  clockShown: boolean;
  clockOffsetMs: number;
  lastAnnouncement: string;
}

const INITIAL: PrototypeState = {
  active: false,
  variant: "A",
  challengeId: "first-passport",
  lang: "app",
  outcomes: [],
  expanded: true,
  clockShown: false,
  clockOffsetMs: 0,
  lastAnnouncement: "",
};

function load(): PrototypeState {
  try {
    const raw = localStorage.getItem(PROTOTYPE_STORAGE_KEY);
    return raw ? { ...INITIAL, ...(JSON.parse(raw) as Partial<PrototypeState>) } : INITIAL;
  } catch {
    return INITIAL;
  }
}

const state = ref<PrototypeState>(load());

watch(state, (value) => localStorage.setItem(PROTOTYPE_STORAGE_KEY, JSON.stringify(value)), {
  deep: true,
});

window.addEventListener("storage", (event) => {
  if (event.key === PROTOTYPE_STORAGE_KEY) state.value = load();
});

function update(patch: Partial<PrototypeState>) {
  state.value = { ...state.value, ...patch };
}

const challenge = computed(() => PROTOTYPE_CHALLENGES[state.value.challengeId]);
const lang = computed<PrototypeLang>(() => {
  if (state.value.lang !== "app") return state.value.lang;
  const appLocale = String((i18n.global.locale as unknown as { value: string }).value);
  return appLocale.startsWith("de") ? "de" : "en";
});
const total = computed(() => challenge.value.tasks.length);
const ratingPending = computed(() => {
  const last = state.value.outcomes.at(-1);
  return last?.state === "done" && last.rating === undefined;
});
// index of the Task waiting for its rating, or -1
const ratingIndex = computed(() => (ratingPending.value ? state.value.outcomes.length - 1 : -1));
// the active Task is hidden while the previous one waits for its rating
const activeIndex = computed(() =>
  ratingPending.value || state.value.outcomes.length >= total.value
    ? -1
    : state.value.outcomes.length,
);
const finished = computed(() => state.value.outcomes.length >= total.value && !ratingPending.value);
// the number shown in the counter: the active Task, or the one just finished while it waits
// for its rating
const currentNumber = computed(() =>
  ratingPending.value
    ? state.value.outcomes.length
    : Math.min(state.value.outcomes.length + 1, total.value),
);
const doneCount = computed(() => state.value.outcomes.filter((o) => o.state === "done").length);
const givenUpCount = computed(
  () => state.value.outcomes.filter((o) => o.state === "given-up").length,
);
// Tasks after the active one: hidden, only counted
const hiddenCount = computed(
  () => total.value - state.value.outcomes.length - (activeIndex.value >= 0 ? 1 : 0),
);
const activeTask = computed(() =>
  activeIndex.value >= 0 ? challenge.value.tasks[activeIndex.value] : undefined,
);
const simulatedNow = computed(() => new Date(Date.now() + state.value.clockOffsetMs));

function label(key: PrototypeLabelKey, params: Record<string, string | number> = {}): string {
  return Object.entries(params).reduce(
    (text, [name, value]) => text.replace(`{${name}}`, String(value)),
    PROTOTYPE_LABELS[key][lang.value],
  );
}

function announce(text: string) {
  update({ lastAnnouncement: text });
}

function finishActive(outcome: PrototypeOutcome) {
  if (activeIndex.value < 0) return;
  const number = activeIndex.value + 1;
  update({ outcomes: [...state.value.outcomes, outcome], expanded: true });
  announce(label(outcome.state === "done" ? "taskDone" : "taskGivenUp", { n: number }));
}

export function usePrototypeChallenge() {
  return {
    state: computed(() => state.value),
    challenge,
    lang,
    total,
    activeIndex,
    activeTask,
    ratingIndex,
    ratingPending,
    finished,
    currentNumber,
    doneCount,
    givenUpCount,
    hiddenCount,
    simulatedNow,
    label,
    text: (value: Record<PrototypeLang, string>) => value[lang.value],
    // the evaluator, simulated: the active Task completes by itself
    simulateCompletion: () => finishActive({ state: "done" }),
    markDone: () => finishActive({ state: "done" }),
    giveUp: () => finishActive({ state: "given-up", rating: null }),
    rate: (rating: PrototypeRating | null) => {
      if (!ratingPending.value) return;
      const outcomes = state.value.outcomes.map((outcome, index) =>
        index === ratingIndex.value ? { ...outcome, rating } : outcome,
      );
      update({ outcomes });
    },
    setExpanded: (expanded: boolean) => update({ expanded }),
    advanceClock: (ms: number) => update({ clockOffsetMs: state.value.clockOffsetMs + ms }),
    setVariant: (variant: PrototypeVariant) => update({ variant, active: true }),
    setChallenge: (challengeId: PrototypeChallengeId) =>
      update({ challengeId, outcomes: [], expanded: true }),
    setLang: (value: PrototypeState["lang"]) => update({ lang: value }),
    toggleClock: () => update({ clockShown: !state.value.clockShown }),
    reset: () => update({ outcomes: [], expanded: true, clockOffsetMs: 0, lastAnnouncement: "" }),
    exit: () => {
      localStorage.removeItem(PROTOTYPE_STORAGE_KEY);
      state.value = INITIAL;
    },
  };
}
