import type {
  AccessCodeChallengeSessionDto,
  ReplayDto,
  ReplayEventDto,
  ReplaySegmentDto,
  ChallengeSessionTaskDto,
} from "@open-dpp/dto";
import { makeListedChallengeSession } from "./listed-challenge-session.ts";
import { ReplayEventType, ReplayIncrementalSource } from "./replay-event-type.ts";

/** Longer than this without interaction is idle time, skipped when the admin asks for it. */
const IDLE_MS = 12_000;
/** How much of an idle stretch stays after the last interaction and before the next. */
const IDLE_KEPT_BEFORE_MS = 2_000;
const IDLE_KEPT_AFTER_MS = 1_500;
/** A stretch without recording longer than this is skipped too. */
const GAP_SKIPPED_FROM_MS = 3_000;

/** What the Participant did, as rrweb's incremental sources tell it: no mutation, no style. */
const INTERACTION_SOURCES: ReadonlySet<number> = new Set([
  ReplayIncrementalSource.MOUSE_MOVE,
  ReplayIncrementalSource.MOUSE_INTERACTION,
  ReplayIncrementalSource.SCROLL,
  ReplayIncrementalSource.INPUT,
  ReplayIncrementalSource.TOUCH_MOVE,
]);

/** A segment on the session's timeline: milliseconds since the start, in server time. */
export interface PlacedSegment {
  id: string;
  tabId: string;
  /** Tabs count from 1 in the order they first recorded. */
  tabNumber: number;
  startMs: number;
  endMs: number;
}

/** A Task from when it came up to its outcome, or to the end of a session it never left. */
export interface TaskSection {
  /** Task n of the Challenge. */
  number: number;
  task: ChallengeSessionTaskDto;
  fromMs: number;
  toMs: number;
}

/** What the replay shows at a moment of the timeline. */
export type ReplayCoverage =
  | { kind: "playing"; segment: PlacedSegment }
  /** No segment arrived at all. */
  | { kind: "none" }
  | { kind: "gap"; fromMs: number; toMs: number }
  /** After the last segment, up to the end of the session. */
  | { kind: "after-last"; fromMs: number; toMs: number }
  | { kind: "cut-off"; atMs: number };

/**
 * One Challenge Session's Replay on one timeline: a position is the real time since the start.
 * Segments arrive on their browser's clock and are moved by their clock difference; Task outcomes
 * and the cut-off are already server times.
 */
export interface ReplayTimeline {
  durationMs: number;
  /** Where playback opens: the first picture, not the hand-over before it. */
  firstFrameMs: number;
  /** In the order they started. */
  segments: readonly PlacedSegment[];
  /** Every tab that recorded, and the cut-off's tab even when none of its segments was stored. */
  tabs: ReadonlyArray<{ tabId: string; number: number }>;
  /** Only the Tasks the Participant reached. */
  sections: readonly TaskSection[];
  cutOffMs: number | null;
  /** The tab whose batch the cut-off refused: its lane is hatched from the cut-off on. */
  cutOffTabId: string | null;
  /** The real time at a moment of the timeline: every time shown stays real. */
  realTimeAt: (ms: number) => Date;
  /** The segment the replay shows: the chosen tab's, otherwise the one that started last. */
  segmentAt: (ms: number, chosenTabId: string | null) => PlacedSegment | undefined;
  coverageAt: (ms: number, chosenTabId: string | null) => ReplayCoverage;
  /** The Task under the playhead: the last one that came up, also while its rating was asked. */
  sectionAt: (ms: number) => TaskSection | undefined;
  /** How far the Simulated Clock ran ahead of real time then, in milliseconds. */
  simulatedOffsetAt: (ms: number) => number;
  /** Where "Skip idle time" jumps from here, or null to play on. */
  skipFrom: (ms: number) => number | null;
}

type SegmentEvents = ReadonlyMap<string, readonly ReplayEventDto[]>;

function isInteraction(event: ReplayEventDto): boolean {
  const source = (event.data as { source?: unknown } | undefined)?.source;
  return (
    event.type === ReplayEventType.INCREMENTAL_SNAPSHOT &&
    typeof source === "number" &&
    INTERACTION_SOURCES.has(source)
  );
}

function placeSegments(segments: readonly ReplaySegmentDto[], startMs: number): PlacedSegment[] {
  const tabNumbers = new Map<string, number>();
  const ordered = [...segments].sort(
    (a, b) =>
      Date.parse(a.startedAt) +
      a.clockDifferenceMs -
      (Date.parse(b.startedAt) + b.clockDifferenceMs),
  );
  return ordered.map((segment) => {
    if (!tabNumbers.has(segment.tabId)) {
      tabNumbers.set(segment.tabId, tabNumbers.size + 1);
    }
    return {
      id: segment.id,
      tabId: segment.tabId,
      tabNumber: tabNumbers.get(segment.tabId) ?? 0,
      startMs: Date.parse(segment.startedAt) + segment.clockDifferenceMs - startMs,
      endMs: Date.parse(segment.endedAt) + segment.clockDifferenceMs - startMs,
    };
  });
}

function sectionsOf(
  tasks: readonly ChallengeSessionTaskDto[],
  startMs: number,
  durationMs: number,
): TaskSection[] {
  return tasks.flatMap((task, index) =>
    task.cameUpAt === null
      ? []
      : [
          {
            number: index + 1,
            task,
            fromMs: Date.parse(task.cameUpAt) - startMs,
            toMs: task.endedAt === null ? durationMs : Date.parse(task.endedAt) - startMs,
          },
        ],
  );
}

/** Stretches between two moments of activity that lie more than `IDLE_MS` apart. */
function idleStretches(
  segments: readonly PlacedSegment[],
  replaySegments: readonly ReplaySegmentDto[],
  events: SegmentEvents | undefined,
  startMs: number,
  durationMs: number,
): Array<{ fromMs: number; toMs: number }> {
  if (!events) {
    return [];
  }
  const clockDifferences = new Map(replaySegments.map((s) => [s.id, s.clockDifferenceMs]));
  const interactions = [...events].flatMap(([segmentId, segmentEvents]) =>
    segmentEvents
      .filter(isInteraction)
      .map((event) => event.timestamp + (clockDifferences.get(segmentId) ?? 0) - startMs),
  );
  // a page load is activity too, and so is the end of the session
  const moments = [...interactions, ...segments.map((s) => s.startMs), durationMs].sort(
    (a, b) => a - b,
  );
  return moments.slice(1).flatMap((moment, index) => {
    const previous = moments[index];
    return moment - previous > IDLE_MS
      ? [{ fromMs: previous + IDLE_KEPT_BEFORE_MS, toMs: moment - IDLE_KEPT_AFTER_MS }]
      : [];
  });
}

export function makeReplayTimeline(
  session: AccessCodeChallengeSessionDto,
  replay: ReplayDto,
  events?: SegmentEvents,
): ReplayTimeline {
  const startMs = Date.parse(session.startedAt);
  const segments = placeSegments(replay.segments, startMs);
  const durationMs =
    makeListedChallengeSession(session).durationMs() ??
    Math.max(0, ...segments.map((segment) => segment.endMs));
  const sections = sectionsOf(session.tasks, startMs, durationMs);
  const cutOffMs = replay.cutOff ? Date.parse(replay.cutOff.at) - startMs : null;
  const tabIds = [
    ...new Set([
      ...segments.map((segment) => segment.tabId),
      ...(replay.cutOff ? [replay.cutOff.tabId] : []),
    ]),
  ];
  const tabs = tabIds.map((tabId, index) => ({ tabId, number: index + 1 }));
  const idle = idleStretches(segments, replay.segments, events, startMs, durationMs);

  function segmentAt(ms: number, chosenTabId: string | null): PlacedSegment | undefined {
    const covering = segments.filter((segment) => segment.startMs <= ms && ms <= segment.endMs);
    return (
      covering.find((segment) => segment.tabId === chosenTabId) ??
      covering.reduce<PlacedSegment | undefined>(
        (latest, segment) => (!latest || segment.startMs > latest.startMs ? segment : latest),
        undefined,
      )
    );
  }

  function nextStartAfter(ms: number): number | undefined {
    return segments.find((segment) => segment.startMs > ms)?.startMs;
  }

  function coverageAt(ms: number, chosenTabId: string | null): ReplayCoverage {
    const segment = segmentAt(ms, chosenTabId);
    if (segment) {
      return { kind: "playing", segment };
    }
    if (segments.length === 0) {
      return { kind: "none" };
    }
    if (cutOffMs !== null && ms >= cutOffMs) {
      return { kind: "cut-off", atMs: cutOffMs };
    }
    const fromMs = segments.reduce(
      (latestEnd, candidate) =>
        candidate.endMs < ms ? Math.max(latestEnd, candidate.endMs) : latestEnd,
      0,
    );
    const toMs = nextStartAfter(ms);
    return toMs === undefined
      ? { kind: "after-last", fromMs, toMs: durationMs }
      : { kind: "gap", fromMs, toMs };
  }

  function skipFrom(ms: number): number | null {
    if (segments.length > 0 && !segmentAt(ms, null)) {
      const target = nextStartAfter(ms) ?? durationMs;
      return target - ms > GAP_SKIPPED_FROM_MS ? target : null;
    }
    return idle.find((stretch) => ms > stretch.fromMs && ms < stretch.toMs)?.toMs ?? null;
  }

  return {
    durationMs,
    firstFrameMs: segments[0]?.startMs ?? 0,
    segments,
    tabs,
    sections,
    cutOffMs,
    cutOffTabId: replay.cutOff?.tabId ?? null,
    realTimeAt: (ms) => new Date(startMs + ms),
    segmentAt,
    coverageAt,
    sectionAt: (ms) => sections.findLast((section) => section.fromMs <= ms),
    simulatedOffsetAt: (ms) =>
      session.clockMoves.findLast((move) => Date.parse(move.at) - startMs <= ms)?.offsetMs ?? 0,
    skipFrom,
  };
}
