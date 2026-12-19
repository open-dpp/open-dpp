// PROTOTYPE (wayfinder #1429, map #1413). Throwaway: stub Challenge Sessions and the recorded run
// every Replay plays. Nothing talks to the backend; deleting only removes a row from memory.
import { computed, ref } from "vue";
import fixtureUrl from "./replay-fixture.json.gz?url";
import type { ReplayLang } from "./replay-prototype-texts.ts";

// rrweb events, untyped here: the prototype only hands them on to the Replayer
export type RecordedEvent = { type: number; timestamp: number; data: Record<string, unknown> };

export interface FixtureSegment {
  id: string;
  tab: number;
  startMs: number;
  endMs: number;
  bytes: number;
  clockDiffMs: number;
  events: RecordedEvent[];
}

interface ReplayFixture {
  durationMs: number;
  marks: Record<string, number>;
  segments: FixtureSegment[];
}

export type Outcome =
  | { kind: "completed"; task: number; atMs: number; alreadyMet?: boolean }
  | { kind: "marked-done"; task: number; atMs: number }
  | { kind: "given-up"; task: number; atMs: number }
  | { kind: "rated"; task: number; atMs: number; score: number; comment?: string }
  | { kind: "rating-skipped"; task: number; atMs: number }
  | { kind: "act"; what: "user-bound" | "org-bound" | "download"; atMs: number }
  | { kind: "clock-moved"; atMs: number; hours: number; offsetAfterH: number };

export type EndReason = "finished" | "signed-out" | "time-limit" | "new-start";
type RecordingKind = "full" | "none" | { cutOffMs: number };

export interface ProtoSession {
  id: string;
  slug: "first-passport" | "onboarding";
  name: string;
  language: ReplayLang;
  code: string;
  issuedBy: string;
  startedAt: Date;
  endedAt: Date | null;
  endReason: EndReason | null;
  outcomes: Outcome[];
  recording: RecordingKind;
}

export interface SessionRecording {
  segments: FixtureSegment[];
  cutOffMs: number | null;
  bytes: number;
}

const MIN = 60_000;
const DAY = 24 * 60 * MIN;
export const RETENTION_DAYS = 90;
export const NOW = new Date("2026-12-15T10:20:00");

async function loadFixture(): Promise<ReplayFixture> {
  const response = await fetch(fixtureUrl);
  if (!response.ok) throw new Error(`PROTOTYPE: the Replay fixture did not load (${response.status})`);
  // Vite's dev server sends the .gz with Content-Encoding: gzip, so the browser may unpack it already
  const bytes = new Uint8Array(await response.arrayBuffer());
  const gzipped = bytes[0] === 0x1f && bytes[1] === 0x8b;
  const text = gzipped
    ? await new Response(
        new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")),
      ).text()
    : new TextDecoder().decode(bytes);
  return JSON.parse(text) as ReplayFixture;
}

export const fixture = ref<ReplayFixture | null>(null);
export const fixtureError = ref<string | null>(null);
loadFixture().then(
  (loaded) => (fixture.value = loaded),
  (error: unknown) => (fixtureError.value = String(error)),
);

// The recorded run's moments, in ms since the session started (see the fixture's note)
const M = {
  t1: 189_300,
  t2: 559_000,
  t3: 642_700,
  t4: 838_500,
  t5: 869_800,
  end: 874_400,
};

function at(day: string, time: string): Date {
  return new Date(`${day}T${time}`);
}

function plus(date: Date, ms: number): Date {
  return new Date(date.getTime() + ms);
}

const SESSIONS: ProtoSession[] = [
  {
    id: "cs-aylin",
    slug: "onboarding",
    name: "Aylin",
    language: "en",
    code: "W3DP-8KZN",
    issuedBy: "Mara L.",
    startedAt: plus(NOW, -12 * MIN),
    endedAt: null,
    endReason: null,
    recording: "full",
    outcomes: [
      { kind: "act", what: "user-bound", atMs: 151_000 },
      { kind: "completed", task: 1, atMs: 151_400 },
      { kind: "rated", task: 1, atMs: 188_000, score: 4 },
    ],
  },
  {
    id: "cs-jonas",
    slug: "first-passport",
    name: "Jonas K.",
    language: "en",
    code: "H9TF-2QMC",
    issuedBy: "Mara L.",
    startedAt: at("2026-12-14", "14:02:10"),
    endedAt: plus(at("2026-12-14", "14:02:10"), M.end),
    endReason: "finished",
    recording: "full",
    outcomes: [
      { kind: "completed", task: 1, atMs: M.t1 },
      {
        kind: "rated",
        task: 1,
        atMs: M.t1 + 80_000,
        score: 4,
        comment: "Found it, but I looked under Templates first.",
      },
      { kind: "completed", task: 2, atMs: M.t2 },
      {
        kind: "rated",
        task: 2,
        atMs: M.t2 + 55_000,
        score: 2,
        comment:
          "The model number was easy once the section was open. The weight hides in a sub-section called “Battery mass”.",
      },
      { kind: "completed", task: 3, atMs: M.t3 },
      { kind: "rating-skipped", task: 3, atMs: M.t3 + 3_000 },
      { kind: "marked-done", task: 4, atMs: M.t4 },
      { kind: "rated", task: 4, atMs: M.t4 + 11_000, score: 5 },
      { kind: "act", what: "download", atMs: M.t5 - 400 },
      { kind: "completed", task: 5, atMs: M.t5 },
      {
        kind: "rated",
        task: 5,
        atMs: M.end - 1_000,
        score: 4,
        comment: "SVG or PNG? I'd have to ask our print shop.",
      },
    ],
  },
  {
    id: "cs-leonie",
    slug: "onboarding",
    name: "Leonie M.",
    language: "de",
    code: "R4XB-7NWE",
    issuedBy: "Kim S.",
    startedAt: at("2026-12-12", "10:15:40"),
    endedAt: plus(at("2026-12-12", "10:15:40"), M.end),
    endReason: "finished",
    recording: "full",
    outcomes: [
      { kind: "act", what: "user-bound", atMs: 170_000 },
      { kind: "completed", task: 1, atMs: 170_500 },
      {
        kind: "rated",
        task: 1,
        atMs: 230_000,
        score: 3,
        comment: "Ich habe die Registrierung erst nicht gefunden, nur die Anmeldung.",
      },
      { kind: "completed", task: 2, atMs: 830_000 },
      { kind: "rated", task: 2, atMs: 840_000, score: 5 },
      { kind: "act", what: "org-bound", atMs: 866_000 },
      { kind: "completed", task: 3, atMs: 866_300 },
      { kind: "rated", task: 3, atMs: M.end - 1_000, score: 4 },
    ],
  },
  {
    id: "cs-p07",
    slug: "first-passport",
    name: "P-07",
    language: "de",
    code: "C2LU-5HYA",
    issuedBy: "Kim S.",
    startedAt: at("2026-12-11", "09:30:05"),
    endedAt: plus(at("2026-12-11", "09:30:05"), 3 * 60 * MIN),
    endReason: "time-limit",
    recording: { cutOffMs: 600_000 },
    outcomes: [
      { kind: "completed", task: 1, atMs: M.t1 },
      {
        kind: "rated",
        task: 1,
        atMs: M.t1 + 40_000,
        score: 2,
        comment: "Ich wusste nicht, welche der zehn Vorlagen die richtige ist.",
      },
      { kind: "clock-moved", atMs: 300_000, hours: 24, offsetAfterH: 24 },
      { kind: "given-up", task: 2, atMs: 590_000 },
      { kind: "rating-skipped", task: 2, atMs: 592_000 },
    ],
  },
  {
    id: "cs-sam",
    slug: "first-passport",
    name: "Sam (dev)",
    language: "en",
    code: "M8QJ-3RVD",
    issuedBy: "Mara L.",
    startedAt: at("2026-12-10", "16:40:00"),
    endedAt: plus(at("2026-12-10", "16:40:00"), 6 * MIN + 10_000),
    endReason: "signed-out",
    recording: "none",
    outcomes: [
      { kind: "completed", task: 1, atMs: 95_000, alreadyMet: false },
      { kind: "rating-skipped", task: 1, atMs: 97_000 },
      { kind: "given-up", task: 2, atMs: 350_000 },
      { kind: "rating-skipped", task: 2, atMs: 352_000 },
    ],
  },
  {
    id: "cs-mehmet",
    slug: "first-passport",
    name: "Mehmet",
    language: "en",
    code: "F6GN-9TPS",
    issuedBy: "Kim S.",
    startedAt: at("2026-09-18", "11:05:00"),
    endedAt: plus(at("2026-09-18", "11:05:00"), M.end),
    endReason: "finished",
    recording: "full",
    outcomes: [
      { kind: "completed", task: 1, atMs: M.t1 },
      { kind: "rated", task: 1, atMs: M.t1 + 30_000, score: 5 },
      { kind: "completed", task: 2, atMs: M.t2 },
      { kind: "rated", task: 2, atMs: M.t2 + 20_000, score: 3 },
      { kind: "completed", task: 3, atMs: M.t3 },
      { kind: "rated", task: 3, atMs: M.t3 + 15_000, score: 4 },
      { kind: "given-up", task: 4, atMs: M.t4 },
      {
        kind: "rated",
        task: 4,
        atMs: M.t4 + 9_000,
        score: 1,
        comment: "No idea how a customer would get there.",
      },
      { kind: "completed", task: 5, atMs: M.t5 },
      { kind: "rating-skipped", task: 5, atMs: M.end - 1_000 },
    ],
  },
];

export interface ProtoCode {
  code: string;
  slug: "first-passport" | "onboarding";
  issuedBy: string;
  issuedAt: Date;
  state: "unused" | "expired" | "withdrawn" | "used";
  sessionId?: string;
}

const EXTRA_CODES: ProtoCode[] = [
  {
    code: "K7MQ-4XRT",
    slug: "first-passport",
    issuedBy: "Mara L.",
    issuedAt: plus(NOW, -40 * MIN),
    state: "unused",
  },
  {
    code: "Z5EV-2CJH",
    slug: "onboarding",
    issuedBy: "Kim S.",
    issuedAt: at("2026-12-13", "17:12:00"),
    state: "withdrawn",
  },
  {
    code: "B8NA-6WQF",
    slug: "onboarding",
    issuedBy: "Kim S.",
    issuedAt: at("2026-12-01", "09:00:00"),
    state: "expired",
  },
];

export const sessions = ref<ProtoSession[]>([...SESSIONS]);
export const emptyScenario = ref(false);

export const visibleSessions = computed(() => (emptyScenario.value ? [] : sessions.value));

export const codes = computed<ProtoCode[]>(() => {
  const used = visibleSessions.value.map<ProtoCode>((s) => ({
    code: s.code,
    slug: s.slug,
    issuedBy: s.issuedBy,
    issuedAt: plus(s.startedAt, -2 * DAY),
    state: "used",
    sessionId: s.id,
  }));
  const extra = emptyScenario.value ? EXTRA_CODES.slice(0, 1) : EXTRA_CODES;
  return [...extra, ...used].sort((a, b) => b.issuedAt.getTime() - a.issuedAt.getTime());
});

export function deleteSession(id: string): void {
  sessions.value = sessions.value.filter((s) => s.id !== id);
}

export function findSession(id: string | undefined): ProtoSession | undefined {
  return visibleSessions.value.find((s) => s.id === id);
}

export function deletionDate(session: ProtoSession): Date {
  return plus(session.startedAt, RETENTION_DAYS * DAY);
}

export function durationMs(session: ProtoSession): number {
  return (session.endedAt ?? NOW).getTime() - session.startedAt.getTime();
}

export function taskCount(session: ProtoSession): number {
  return session.slug === "first-passport" ? 5 : 3;
}

export function recordingOf(session: ProtoSession, loaded: ReplayFixture | null): SessionRecording {
  if (!loaded || session.recording === "none") return { segments: [], cutOffMs: null, bytes: 0 };
  if (session.recording === "full") {
    return {
      segments: loaded.segments,
      cutOffMs: null,
      bytes: loaded.segments.reduce((sum, s) => sum + s.bytes, 0),
    };
  }
  const { cutOffMs } = session.recording;
  const segments = loaded.segments
    .filter((s) => s.startMs < cutOffMs)
    .map((s) => {
      const events = s.events.filter((e) => e.timestamp <= cutOffMs);
      return { ...s, events, endMs: Math.min(s.endMs, cutOffMs), bytes: JSON.stringify(events).length };
    });
  // a cut-off Replay is shown at its real size: 100 MB
  return { segments, cutOffMs, bytes: 100 * 1024 * 1024 };
}
