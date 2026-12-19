// PROTOTYPE (wayfinder #1429, map #1413). Throwaway: what the Replay view computes from the
// outcome entries of a Challenge Session (#1422): task states, chapters, the merged mark list.
import type { Outcome, ProtoSession } from "./replay-prototype-data.ts";
import { durationMs, taskCount } from "./replay-prototype-data.ts";
import { replayText, type ReplayLang } from "./replay-prototype-texts.ts";

export type TaskState = "done" | "marked-done" | "given-up" | "active" | "not-reached";

export interface TaskSummary {
  task: number;
  state: TaskState;
  alreadyMet: boolean;
  startMs: number | null;
  endMs: number | null;
  score: number | null;
  ratingSkipped: boolean;
  comment: string | null;
  ratedAtMs: number | null;
}

export interface TimelineMark {
  atMs: number;
  kind: Outcome["kind"] | "session-started" | "session-ended";
  task: number | null;
  label: string;
  detail: string | null;
  icon: string;
  tone: "success" | "danger" | "info" | "muted";
}

function endOf(outcome: Outcome | undefined): number | null {
  return outcome ? outcome.atMs : null;
}

export function taskSummaries(session: ProtoSession): TaskSummary[] {
  const total = taskCount(session);
  return Array.from({ length: total }, (_, index) => index + 1).reduce<TaskSummary[]>(
    (acc, task) => {
      const own = session.outcomes.filter((o) => "task" in o && o.task === task);
      const ending = own.find(
        (o) => o.kind === "completed" || o.kind === "marked-done" || o.kind === "given-up",
      );
      const rating = own.find((o) => o.kind === "rated" || o.kind === "rating-skipped");
      const previous = acc.at(-1);
      const startMs =
        task === 1
          ? 0
          : previous && previous.state !== "not-reached" && previous.state !== "active"
            ? (previous.ratedAtMs ?? previous.endMs)
            : null;
      const state: TaskState = ending
        ? ending.kind === "completed"
          ? "done"
          : ending.kind
        : startMs !== null && session.endedAt === null
          ? "active"
          : "not-reached";
      return [
        ...acc,
        {
          task,
          state,
          alreadyMet: ending?.kind === "completed" && Boolean(ending.alreadyMet),
          startMs,
          endMs: endOf(ending),
          score: rating?.kind === "rated" ? rating.score : null,
          ratingSkipped: rating?.kind === "rating-skipped",
          comment: rating?.kind === "rated" ? (rating.comment ?? null) : null,
          ratedAtMs: rating ? rating.atMs : null,
        },
      ];
    },
    [],
  );
}

export function averageEase(session: ProtoSession): number | null {
  const scores = session.outcomes.flatMap((o) => (o.kind === "rated" ? [o.score] : []));
  return scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null;
}

export function commentCount(session: ProtoSession): number {
  return session.outcomes.filter((o) => o.kind === "rated" && o.comment).length;
}

export function clockOffsetAt(session: ProtoSession, atMs: number): number {
  return session.outcomes.reduce(
    (offset, o) => (o.kind === "clock-moved" && o.atMs <= atMs ? o.offsetAfterH : offset),
    0,
  );
}

function markFor(lang: ReplayLang, o: Outcome): TimelineMark {
  const t = (key: Parameters<typeof replayText>[1], v: Record<string, string | number> = {}) =>
    replayText(lang, key, v);
  switch (o.kind) {
    case "completed":
      return {
        atMs: o.atMs,
        kind: o.kind,
        task: o.task,
        label: `${t("taskN", { n: o.task })}: ${t(o.alreadyMet ? "alreadyMet" : "done")}`,
        detail: null,
        icon: "pi pi-check-circle",
        tone: "success",
      };
    case "marked-done":
      return {
        atMs: o.atMs,
        kind: o.kind,
        task: o.task,
        label: `${t("taskN", { n: o.task })}: ${t("markedDone")}`,
        detail: null,
        icon: "pi pi-flag",
        tone: "success",
      };
    case "given-up":
      return {
        atMs: o.atMs,
        kind: o.kind,
        task: o.task,
        label: `${t("taskN", { n: o.task })}: ${t("givenUp")}`,
        detail: null,
        icon: "pi pi-times-circle",
        tone: "danger",
      };
    case "rated":
      return {
        atMs: o.atMs,
        kind: o.kind,
        task: o.task,
        label: `${t("taskN", { n: o.task })}: ${t("easeOf5", { s: o.score })}`,
        detail: o.comment ?? null,
        icon: "pi pi-star",
        tone: "info",
      };
    case "rating-skipped":
      return {
        atMs: o.atMs,
        kind: o.kind,
        task: o.task,
        label: `${t("taskN", { n: o.task })}: ${t("ratingSkipped")}`,
        detail: null,
        icon: "pi pi-star",
        tone: "muted",
      };
    case "act":
      return {
        atMs: o.atMs,
        kind: o.kind,
        task: null,
        label: t(o.what === "user-bound" ? "userBound" : o.what === "org-bound" ? "orgBound" : "download"),
        detail: null,
        icon: o.what === "download" ? "pi pi-download" : o.what === "user-bound" ? "pi pi-user" : "pi pi-building",
        tone: "muted",
      };
    case "clock-moved":
      return {
        atMs: o.atMs,
        kind: o.kind,
        task: null,
        label: t("clockMoved", { h: o.hours }),
        detail: null,
        icon: "pi pi-clock",
        tone: "muted",
      };
  }
}

export function timelineMarks(lang: ReplayLang, session: ProtoSession): TimelineMark[] {
  const ended: TimelineMark[] = session.endedAt
    ? [
        {
          atMs: durationMs(session),
          kind: "session-ended",
          task: null,
          label: replayText(lang, "sessionEnded"),
          detail: null,
          icon: "pi pi-stop-circle",
          tone: "muted",
        },
      ]
    : [];
  return [
    {
      atMs: 0,
      kind: "session-started" as const,
      task: null,
      label: replayText(lang, "sessionStarted"),
      detail: null,
      icon: "pi pi-play-circle",
      tone: "muted" as const,
    },
    ...session.outcomes.map((o) => markFor(lang, o)),
    ...ended,
  ].sort((a, b) => a.atMs - b.atMs);
}

export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = h ? String(m).padStart(2, "0") : String(m);
  return `${h ? `${h}:` : ""}${mm}:${String(s).padStart(2, "0")}`;
}

export function formatClock(lang: ReplayLang, date: Date): string {
  return date.toLocaleTimeString(lang === "de" ? "de-DE" : "en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function formatDate(lang: ReplayLang, date: Date, withTime = false): string {
  return date.toLocaleString(lang === "de" ? "de-DE" : "en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  });
}

export function formatBytes(bytes: number): string {
  return bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} kB`;
}

export function toneClass(tone: TimelineMark["tone"]): string {
  return {
    success: "text-green-700",
    danger: "text-red-700",
    info: "text-amber-700",
    muted: "text-gray-500",
  }[tone];
}
