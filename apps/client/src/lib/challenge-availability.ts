import {
  type ChallengeAvailabilityDto,
  ChallengeStartKindDto,
  ChallengeUnavailableReasonDto,
  type ChallengeUnavailableReasonDtoType,
  type ConsentTextDto,
  type RunningChallengeSessionDto,
} from "@open-dpp/dto";
import { getShortLocale } from "../stores/language.ts";
import { makeChallenge } from "./challenge.ts";

/** A Challenge Session already running in the browser that opened the start page. */
export interface RunningChallengeSession {
  /** The title of its Challenge in the language of a locale such as `de` or `en-US`. */
  titleIn: (locale: string) => string;
  /** When it started, as a local time in the locale's format, such as `10:05`. */
  startTimeIn: (locale: string) => string;
}

/** What the start page learns about a Challenge link before anyone types. */
export interface ChallengeAvailability {
  /** The title in the language of a locale; null for a Challenge that does not exist. */
  titleIn: (locale: string) => string | null;
  /** The Participant starts on the sign-in page, not signed in inside a prepared Organization. */
  startsBeforeSignUp: () => boolean;
  /** No Challenge has the link's address. */
  isUnknownChallenge: () => boolean;
  /** Why the Challenge can't start; null while it can. */
  unavailableReason: () => ChallengeUnavailableReasonDtoType | null;
  /** The consent text in the language of a locale; null while the Challenge can't start. */
  consentIn: (locale: string) => ConsentTextDto | null;
  runningSession: () => RunningChallengeSession | null;
}

function makeRunningChallengeSession(dto: RunningChallengeSessionDto): RunningChallengeSession {
  return {
    titleIn: (locale) => makeChallenge({ id: dto.challengeId, title: dto.title }).titleIn(locale),
    startTimeIn: (locale) =>
      new Date(dto.startedAt).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" }),
  };
}

export function makeChallengeAvailability(dto: ChallengeAvailabilityDto): ChallengeAvailability {
  return {
    titleIn: (locale) =>
      dto.title ? makeChallenge({ id: dto.challengeId, title: dto.title }).titleIn(locale) : null,
    startsBeforeSignUp: () => dto.startKind === ChallengeStartKindDto.BEFORE_SIGN_UP,
    isUnknownChallenge: () =>
      !dto.availability.available &&
      dto.availability.reason === ChallengeUnavailableReasonDto.UNKNOWN_CHALLENGE,
    unavailableReason: () => (dto.availability.available ? null : dto.availability.reason),
    consentIn: (locale) => dto.consent?.[getShortLocale(locale)] ?? null,
    runningSession: () =>
      dto.runningSession ? makeRunningChallengeSession(dto.runningSession) : null,
  };
}
