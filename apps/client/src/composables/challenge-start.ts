import {
  ChallengeUnavailableReasonDto,
  type ChallengeUnavailableReasonDtoType,
  type DisplayLanguageType,
  type StartChallengeSessionDto,
  StartChallengeSessionDtoSchema,
} from "@open-dpp/dto";
import { useAsyncState } from "@vueuse/core";
import { isAxiosError } from "axios";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { authClient } from "../auth-client.ts";
import { makeTypedAccessCode } from "../lib/access-code.ts";
import apiClient from "../lib/api-client.ts";
import { makeChallengeAvailability } from "../lib/challenge-availability.ts";
import { makeChallengeLanding } from "../lib/challenge-landing.ts";
import { navigateTo } from "../lib/navigation.ts";
import { getShortLocale } from "../stores/language.ts";
import { HTTPCode } from "../stores/http-codes.ts";
import { convertLanguageToLocale } from "../translations/util.ts";

const TEXTS = "challengeMode.start";
const SETTINGS = "organizations.admin.instanceSettings";

/** The setting an interviewer changes so that the Challenge can start, if one does it. */
const SETTING_OF_REASON: Partial<Record<ChallengeUnavailableReasonDtoType, string>> = {
  [ChallengeUnavailableReasonDto.CHALLENGE_MODE_OFF]: "challengeModeEnabled",
  [ChallengeUnavailableReasonDto.SIGN_UP_CLOSED]: "signupEnabled",
  [ChallengeUnavailableReasonDto.ORGANIZATION_CREATION_CLOSED]: "organizationCreationEnabled",
};

/** A start the backend refused or could not finish, shown above the button. */
type StartFailure = "failed" | "throttled";

/**
 * What takes the focus once a start runs or ends, since locking the fields drops it to the page:
 * the wait, the code the backend refused, the button that tries again, or the card of a Challenge
 * that can no longer start.
 */
export type StartFocus = "wait" | "code" | "retry" | "card";

interface SignedInUser {
  firstName?: string | null;
  lastName?: string | null;
  email: string;
}

function nameOf(user: SignedInUser): string {
  return [user.firstName, user.lastName].filter(Boolean).join(" ") || user.email;
}

/**
 * The Challenge start page: what it learns about the link, the form and the start. The language
 * chosen here is the user interface's and becomes the Challenge Session's.
 */
export function useChallengeStart(challengeId: string) {
  const { t, locale } = useI18n();

  // The page shows a failed load as a Challenge that can't start, so nothing else reports it.
  const {
    state: availabilityDto,
    error: loadError,
    execute: loadAvailability,
  } = useAsyncState(
    async () => (await apiClient.dpp.challengeMode.getAvailability(challengeId)).data,
    null,
    {
      immediate: false,
      resetOnExecute: false,
      onError: (error) => console.error("Could not load the Challenge's availability", error),
    },
  );
  // Hand-written rather than `isReady`: the page shows the card once the answer is in, a failed
  // one included, and also waits for the session.
  const answered = ref(false);

  const signedInName = ref<string | null>(null);

  async function load() {
    const [, session] = await Promise.all([loadAvailability(), authClient.getSession()]);
    if (session.error) {
      console.error("Could not read who is signed in in this browser", session.error);
    }
    signedInName.value = session.data?.user ? nameOf(session.data.user) : null;
    answered.value = true;
  }

  const language = computed<DisplayLanguageType>({
    get: () => getShortLocale(locale.value),
    set: (next) => {
      locale.value = convertLanguageToLocale(next);
    },
  });

  const availability = computed(() =>
    availabilityDto.value ? makeChallengeAvailability(availabilityDto.value) : null,
  );
  const title = computed(() => availability.value?.titleIn(locale.value) ?? null);
  const consentText = computed(() => availability.value?.consentIn(locale.value) ?? null);
  const startsBeforeSignUp = computed(() => availability.value?.startsBeforeSignUp() ?? false);
  const whereYouStart = computed(() =>
    t(`${TEXTS}.${startsBeforeSignUp.value ? "startsBeforeSignUp" : "startsSignedIn"}`),
  );
  const busyHint = computed(() =>
    t(`${TEXTS}.busy.${startsBeforeSignUp.value ? "short" : "long"}`),
  );

  const unavailable = computed(() => {
    if (!availability.value) {
      return loadError.value ? { title: t(`${TEXTS}.unavailable.title`), note: null } : null;
    }
    const reason = availability.value.unavailableReason();
    if (!reason) return null;
    const setting = SETTING_OF_REASON[reason];
    return {
      title: t(
        `${TEXTS}.unavailable.${availability.value.isUnknownChallenge() ? "unknownTitle" : "title"}`,
      ),
      note: t(`${TEXTS}.unavailable.reasons.${reason}`, {
        settings: t(`${SETTINGS}.title`),
        setting: setting ? t(`${SETTINGS}.${setting}.title`) : "",
        title: title.value ?? "",
      }),
    };
  });

  const runningSession = computed(() => availability.value?.runningSession() ?? null);
  const warnings = computed(() => {
    const running = runningSession.value;
    return [
      ...(signedInName.value ? [t(`${TEXTS}.signedIn`, { name: signedInName.value })] : []),
      ...(running
        ? [
            t(`${TEXTS}.running`, {
              title: running.titleIn(locale.value),
              time: running.startTimeIn(locale.value),
            }),
          ]
        : []),
    ];
  });

  const form = useStartForm(t);

  const leaving = ref(false);
  const rechecking = ref(false);
  const failure = ref<StartFailure | null>(null);
  const focus = ref<StartFocus | null>(null);
  /** The start found Challenge Mode off or no longer set up, which the page asks about again. */
  const refusedAsUnavailable = ref(false);

  function onStartFailed(error: unknown) {
    const status = isAxiosError(error) ? error.response?.status : undefined;
    if (status === HTTPCode.FORBIDDEN) {
      form.rejectCode();
      focus.value = "code";
    } else if (status === HTTPCode.NOT_FOUND || status === HTTPCode.CONFLICT) {
      refusedAsUnavailable.value = true;
    } else {
      failure.value = status === HTTPCode.TOO_MANY_REQUESTS ? "throttled" : "failed";
      focus.value = "retry";
      if (status !== HTTPCode.SERVICE_UNAVAILABLE && status !== HTTPCode.TOO_MANY_REQUESTS) {
        console.error("Could not start the Challenge Session", error);
      }
    }
  }

  // The page shows every failure in its form, so nothing else reports it.
  const { isLoading: starting, execute: executeStart } = useAsyncState(
    async (body: StartChallengeSessionDto) =>
      (await apiClient.dpp.challengeMode.startSession(body)).data,
    null,
    { immediate: false, onError: onStartFailed },
  );
  const busy = computed(() => starting.value || rechecking.value || leaving.value);

  /** Switched off or no longer set up since the page loaded: the card then says why. */
  async function recheckAvailability() {
    rechecking.value = true;
    try {
      await loadAvailability();
    } finally {
      rechecking.value = false;
    }
    if (availability.value?.unavailableReason()) {
      focus.value = "card";
    } else {
      failure.value = "failed";
      focus.value = "retry";
    }
  }

  async function start() {
    if (busy.value) return;
    failure.value = null;
    refusedAsUnavailable.value = false;
    if (!form.check()) return;
    focus.value = "wait";
    const started = await executeStart(0, {
      challengeId,
      participantName: form.name.value.trim(),
      accessCode: form.code.value,
      consent: true,
      language: language.value,
    });
    if (!started) {
      if (refusedAsUnavailable.value) await recheckAvailability();
      return;
    }
    // The browser now belongs to another User, or to nobody: a new page load forgets the last one.
    leaving.value = true;
    navigateTo(makeChallengeLanding(started.landing).path());
  }

  return {
    answered,
    load,
    language,
    title,
    consentText,
    whereYouStart,
    busyHint,
    unavailable,
    warnings,
    hasRunningSession: computed(() => runningSession.value !== null),
    name: form.name,
    code: form.code,
    consented: form.consented,
    codeRejected: form.codeRejected,
    errors: form.errors,
    failure: computed(() => (failure.value ? t(`${TEXTS}.${failure.value}`) : null)),
    busy,
    focus,
    start,
  };
}

const ParticipantNameSchema = StartChallengeSessionDtoSchema.shape.participantName;

/** Name, Access Code and consent, each with its error once the Participant has tried to start. */
function useStartForm(t: (key: string) => string) {
  const name = ref("");
  const typedCode = ref("");
  const consented = ref(false);
  const attempted = ref(false);
  /** The backend said "This code is not valid" for the code as it still stands. */
  const codeRejected = ref(false);

  const code = computed({
    get: () => typedCode.value,
    set: (typed: string) => {
      const shown = makeTypedAccessCode(typed).shown();
      if (shown === typedCode.value) return;
      typedCode.value = shown;
      codeRejected.value = false;
    },
  });

  const nameError = computed(() => {
    const parsed = ParticipantNameSchema.safeParse(name.value);
    if (parsed.success) return null;
    const tooLong = parsed.error.issues.some((issue) => issue.code === "too_big");
    return t(`${TEXTS}.name.${tooLong ? "tooLong" : "required"}`);
  });
  const codeError = computed(() =>
    makeTypedAccessCode(typedCode.value).isComplete() ? null : t(`${TEXTS}.code.format`),
  );
  const consentError = computed(() => (consented.value ? null : t(`${TEXTS}.consentRequired`)));

  const errors = computed(() => ({
    name: attempted.value ? nameError.value : null,
    code: codeRejected.value
      ? t(`${TEXTS}.code.invalid`)
      : attempted.value
        ? codeError.value
        : null,
    consent: attempted.value ? consentError.value : null,
  }));

  /** Shows every error from now on; true when the start can be sent. */
  function check(): boolean {
    attempted.value = true;
    return !nameError.value && !codeError.value && !consentError.value;
  }

  function rejectCode() {
    codeRejected.value = true;
  }

  return { name, code, consented, codeRejected, errors, check, rejectCode };
}
