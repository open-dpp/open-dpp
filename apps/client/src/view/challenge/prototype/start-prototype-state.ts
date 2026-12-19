// PROTOTYPE (wayfinder #1428, map #1413). Throwaway stub of the Challenge start page's state.
// Nothing talks to the backend: the availability answer and the outcome of a start come from the
// `scenario` query parameter. A successful start hands over to the panel prototype (#1420): it
// sets the panel's Challenge and language and opens the landing page with the dock (variant A).
import { computed, ref } from "vue";
import { i18n } from "../../../translations/i18n.ts";
import { router } from "../../../router";
import {
  type PrototypeChallengeId,
  type PrototypeLang,
  PROTOTYPE_CHALLENGES,
} from "../../../components/challenge/prototype/prototype-challenge-data.ts";
import { usePrototypeChallenge } from "../../../components/challenge/prototype/prototype-challenge-state.ts";
import {
  fill,
  PROTOTYPE_CONTROLLER,
  PROTOTYPE_RETENTION_DAYS,
  PROTOTYPE_SIGNED_IN_USER,
  START_TEXTS,
  type StartTextKey,
  WHERE_YOU_START,
} from "./start-prototype-texts.ts";

export const START_VARIANTS = ["A", "B", "C"] as const;
export type StartVariant = (typeof START_VARIANTS)[number];
export const START_VARIANT_NAMES: Record<StartVariant, string> = {
  A: "Sign-in card",
  B: "Dossier page",
  C: "Two steps",
};

export const START_SCENARIOS = [
  "ready",
  "signed-in",
  "running",
  "signed-in+running",
  "busy",
  "invalid-code",
  "failed",
  "throttled",
  "off",
  "unknown",
  "signup-off",
  "org-closed",
  "not-set-up",
] as const;
export type StartScenario = (typeof START_SCENARIOS)[number];

type UnavailableReason = "off" | "unknown" | "signup-off" | "org-closed" | "not-set-up";
type ServerError = "invalidCode" | "failed" | "throttled";
type Phase = "form" | "busy";

const REASON_TEXT: Record<UnavailableReason, StartTextKey> = {
  off: "reasonOff",
  unknown: "reasonUnknown",
  "signup-off": "reasonSignupOff",
  "org-closed": "reasonOrgClosed",
  "not-set-up": "reasonNotSetUp",
};
const OUTCOME_OF: Partial<Record<StartScenario, ServerError>> = {
  "invalid-code": "invalidCode",
  failed: "failed",
  throttled: "throttled",
};
const PREPARE_MS: Record<PrototypeChallengeId, number> = {
  onboarding: 700,
  "first-passport": 3500,
};
const CODE_LENGTH = 8;
const NAME_MAX = 60;
const PREFILLED = { name: "Alex", code: "K7MQ-4XRT" };

// typed as a plain string by createI18n; main.ts casts the same way
const appLocale = i18n.global.locale as unknown as { value: string };

function initialLang(): PrototypeLang {
  return appLocale.value.startsWith("de") ? "de" : "en";
}

const lang = ref<PrototypeLang>(initialLang());
const slug = ref<string>("first-passport");
const scenario = ref<StartScenario>("ready");
const name = ref("");
const code = ref("");
const consent = ref(false);
// a start was tried (every field shows its error) / step 1 of variant C was sent (name and code)
const attempted = ref(false);
const detailsAttempted = ref(false);
const phase = ref<Phase>("form");
const serverError = ref<ServerError | null>(null);
const runningSince = new Date(Date.now() - 25 * 60 * 1000);

const challenge = computed(() =>
  slug.value in PROTOTYPE_CHALLENGES
    ? PROTOTYPE_CHALLENGES[slug.value as PrototypeChallengeId]
    : undefined,
);

const unavailableReason = computed<UnavailableReason | null>(() => {
  const current = scenario.value;
  if (!challenge.value) return "unknown";
  if (current === "off" || current === "not-set-up") return current;
  if (current === "signup-off" || current === "org-closed") {
    return slug.value === "onboarding" ? current : null;
  }
  return null;
});

const signedIn = computed(() => scenario.value.startsWith("signed-in"));
const running = computed(() => scenario.value.endsWith("running"));

function t(key: StartTextKey, values: Record<string, string | number> = {}): string {
  return fill(START_TEXTS[key][lang.value], {
    controller: PROTOTYPE_CONTROLLER,
    days: PROTOTYPE_RETENTION_DAYS,
    withdrawUrl: `${window.location.origin}/challenge/withdraw`,
    user: PROTOTYPE_SIGNED_IN_USER,
    ...values,
  });
}

const title = computed(() => (challenge.value ? challenge.value.title[lang.value] : ""));
const whereYouStart = computed(() =>
  challenge.value ? WHERE_YOU_START[challenge.value.id][lang.value] : "",
);
const otherTitle = computed(() =>
  slug.value === "onboarding"
    ? PROTOTYPE_CHALLENGES["first-passport"].title[lang.value]
    : PROTOTYPE_CHALLENGES.onboarding.title[lang.value],
);
const runningLine = computed(() =>
  t("running", {
    title: otherTitle.value,
    time: runningSince.toLocaleTimeString(lang.value, { hour: "2-digit", minute: "2-digit" }),
  }),
);

const nameError = computed(() => {
  const trimmed = name.value.trim();
  if (trimmed.length === 0) return t("nameRequired");
  return trimmed.length > NAME_MAX ? t("nameTooLong") : null;
});
const codeError = computed(() => {
  if (serverError.value === "invalidCode") return t("invalidCode");
  return code.value.replace("-", "").length === CODE_LENGTH ? null : t("codeFormat");
});
const consentError = computed(() => (consent.value ? null : t("consentRequired")));
const errors = computed(() => {
  const details = attempted.value || detailsAttempted.value;
  return {
    name: details ? nameError.value : null,
    code: details || serverError.value ? codeError.value : null,
    consent: attempted.value ? consentError.value : null,
  };
});
const bannerError = computed(() =>
  serverError.value === "failed" || serverError.value === "throttled" ? t(serverError.value) : null,
);

/** Uppercase, letters and digits only, a hyphen after the fourth character. */
function normalizeCode(raw: string): string {
  const plain = raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, CODE_LENGTH);
  return plain.length > 4 ? `${plain.slice(0, 4)}-${plain.slice(4)}` : plain;
}

function setCode(raw: string) {
  code.value = normalizeCode(raw);
  if (serverError.value === "invalidCode") serverError.value = null;
}

function setLang(value: PrototypeLang) {
  lang.value = value;
  appLocale.value = value === "de" ? "de-DE" : "en-US";
}

function configure(nextSlug: string, nextScenario: StartScenario) {
  slug.value = nextSlug;
  scenario.value = nextScenario;
  const outcome = OUTCOME_OF[nextScenario];
  const prefill = outcome !== undefined || nextScenario === "busy";
  name.value = prefill ? PREFILLED.name : "";
  code.value = prefill ? PREFILLED.code : "";
  consent.value = prefill;
  attempted.value = false;
  detailsAttempted.value = false;
  serverError.value = outcome ?? null;
  phase.value = nextScenario === "busy" ? "busy" : "form";
}

function detailsValid(): boolean {
  detailsAttempted.value = true;
  return nameError.value === null && codeError.value === null;
}

function handOverToPanel() {
  if (!challenge.value) return;
  const panel = usePrototypeChallenge();
  panel.setChallenge(challenge.value.id);
  panel.reset();
  panel.setLang(lang.value);
  panel.setVariant("A");
  const path = challenge.value.id === "onboarding" ? "/signin" : "/";
  void router.push({ path, query: { variant: "A" } });
}

async function start(): Promise<void> {
  attempted.value = true;
  serverError.value = null;
  if (nameError.value || codeError.value || consentError.value || !challenge.value) return;
  phase.value = "busy";
  if (scenario.value === "busy") return; // stays busy, for looking at it
  await new Promise((resolve) => setTimeout(resolve, PREPARE_MS[challenge.value!.id]));
  const outcome = OUTCOME_OF[scenario.value];
  phase.value = "form";
  if (outcome) {
    serverError.value = outcome;
    return;
  }
  handOverToPanel();
}

export function useStartPrototype() {
  return {
    lang,
    slug,
    scenario,
    name,
    code,
    consent,
    phase,
    challenge,
    title,
    whereYouStart,
    unavailableReason,
    reasonText: computed(() =>
      unavailableReason.value ? t(REASON_TEXT[unavailableReason.value]) : "",
    ),
    signedIn,
    running,
    runningLine,
    errors,
    bannerError,
    serverError,
    t,
    setCode,
    setLang,
    configure,
    detailsValid,
    start,
  };
}
