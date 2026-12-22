import type { ReplayEventDto } from "@open-dpp/dto";
import { Replayer } from "@rrweb/replay";
import "@rrweb/replay/dist/style.css";
import { useRafFn, useResizeObserver } from "@vueuse/core";
import { computed, onBeforeUnmount, type Ref, ref, shallowRef, watch } from "vue";
import { ReplayEventType } from "../lib/replay-event-type.ts";
import type { PlacedSegment, ReplayTimeline } from "../lib/replay-timeline.ts";

/** A Replay with every segment's events, ready to play. */
export interface LoadedReplay {
  timeline: ReplayTimeline;
  events: ReadonlyMap<string, readonly ReplayEventDto[]>;
}

export const REPLAY_SPEEDS = [1, 2, 4, 8] as const;
export type ReplaySpeed = (typeof REPLAY_SPEEDS)[number];

/** How long the pill that says how much was skipped stays. */
const SKIPPED_NOTICE_MS = 2_500;
/** Until a segment's Meta event says otherwise. */
const DEFAULT_VIEWPORT = { width: 1280, height: 800 } as const;

type ReplayerEvents = ConstructorParameters<typeof Replayer>[0];

function viewportOf(events: readonly ReplayEventDto[]): { width: number; height: number } {
  const meta = events.find((event) => event.type === ReplayEventType.META);
  const data = meta?.data as { width?: unknown; height?: unknown } | undefined;
  return typeof data?.width === "number" && typeof data.height === "number"
    ? { width: data.width, height: data.height }
    : DEFAULT_VIEWPORT;
}

/**
 * One playhead over a whole Challenge Session, driving rrweb's bare `Replayer` one segment at a
 * time: the segment under the playhead plays, the newest tab's where tabs overlap unless the admin
 * chose one. The events are untrusted input of the Participant's browser, so they play only in
 * rrweb's sandboxed iframe, with canvas replay off.
 */
export function useReplayPlayer(replay: Readonly<Ref<LoadedReplay | null>>) {
  const currentMs = ref(replay.value?.timeline.firstFrameMs ?? 0);
  const playing = ref(false);
  const speed = ref<ReplaySpeed>(1);
  const skipIdle = ref(true);
  const chosenTabId = ref<string | null>(null);
  /** How much "Skip idle time" just jumped over; null once the pill is gone. */
  const skippedMs = ref<number | null>(null);
  const viewport = ref<{ width: number; height: number }>(DEFAULT_VIEWPORT);

  const timeline = computed(() => replay.value?.timeline ?? null);
  const durationMs = computed(() => timeline.value?.durationMs ?? 0);
  const activeSegment = computed(() =>
    timeline.value?.segmentAt(currentMs.value, chosenTabId.value),
  );
  const coverage = computed(
    () => timeline.value?.coverageAt(currentMs.value, chosenTabId.value) ?? null,
  );

  // The imperative side: rrweb draws into the host element the stage hands over
  const host = shallowRef<HTMLElement | null>(null);
  let replayer: Replayer | null = null;
  let replayerSegmentId: string | null = null;
  let noticeTimer: ReturnType<typeof setTimeout> | undefined;

  function applyScale() {
    const wrapper = host.value?.querySelector<HTMLElement>(".replayer-wrapper");
    if (!host.value || !wrapper) return;
    wrapper.style.transform = `scale(${host.value.clientWidth / viewport.value.width})`;
    wrapper.style.transformOrigin = "top left";
  }
  useResizeObserver(host, applyScale);

  function destroyReplayer() {
    replayer?.destroy();
    replayer = null;
    replayerSegmentId = null;
    host.value?.replaceChildren();
  }

  function replayerFor(segment: PlacedSegment): Replayer | null {
    if (replayer && replayerSegmentId === segment.id) return replayer;
    destroyReplayer();
    const events = replay.value?.events.get(segment.id) ?? [];
    // rrweb needs a Meta event and a full snapshot at least
    if (!host.value || events.length < 2) return null;
    viewport.value = viewportOf(events);
    replayer = new Replayer([...events] as unknown as ReplayerEvents, {
      root: host.value,
      speed: speed.value,
      mouseTail: false,
      skipInactive: false,
      showWarning: false,
      triggerFocus: false,
      UNSAFE_replayCanvas: false,
    });
    replayerSegmentId = segment.id;
    applyScale();
    return replayer;
  }

  /** Shows the segment under the playhead at the playhead's moment, playing or paused. */
  function sync() {
    const segment = activeSegment.value;
    if (!segment) {
      replayer?.pause();
      return;
    }
    const offset = currentMs.value - segment.startMs;
    const target = replayerFor(segment);
    if (playing.value) target?.play(offset);
    else target?.pause(offset);
  }

  function showSkipped(ms: number) {
    skippedMs.value = ms;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => (skippedMs.value = null), SKIPPED_NOTICE_MS);
  }

  /** Where the playhead goes `elapsedMs` of real time later, and whether it jumped. */
  function advance(from: number, elapsedMs: number): { next: number; jumped: boolean } {
    const next = Math.min(from + elapsedMs * speed.value, durationMs.value);
    const target =
      skipIdle.value && next < durationMs.value ? timeline.value?.skipFrom(next) : null;
    if (target === null || target === undefined) return { next, jumped: false };
    showSkipped(target - next);
    return { next: target, jumped: true };
  }

  const { pause: stopTicking, resume: startTicking } = useRafFn(
    ({ delta }) => {
      const before = activeSegment.value?.id;
      const { next, jumped } = advance(currentMs.value, delta);
      currentMs.value = next;
      if (next >= durationMs.value) {
        playing.value = false;
        stopTicking();
      }
      if (jumped || activeSegment.value?.id !== before || !playing.value) sync();
    },
    { immediate: false },
  );

  function attach(element: HTMLElement) {
    host.value = element;
    sync();
  }

  function detach() {
    stopTicking();
    clearTimeout(noticeTimer);
    destroyReplayer();
    host.value = null;
  }

  function seek(ms: number) {
    currentMs.value = Math.min(Math.max(0, ms), durationMs.value);
    sync();
  }

  function toggle() {
    if (!playing.value && currentMs.value >= durationMs.value) {
      currentMs.value = timeline.value?.firstFrameMs ?? 0;
    }
    playing.value = !playing.value;
    if (playing.value) startTicking();
    else stopTicking();
    sync();
  }

  function setSpeed(value: ReplaySpeed) {
    speed.value = value;
    replayer?.setConfig({ speed: value });
  }

  /** null follows the newest tab. */
  function chooseTab(tabId: string | null) {
    chosenTabId.value = tabId;
    sync();
  }

  watch(replay, (loaded) => {
    playing.value = false;
    stopTicking();
    chosenTabId.value = null;
    currentMs.value = loaded?.timeline.firstFrameMs ?? 0;
    destroyReplayer();
    sync();
  });
  onBeforeUnmount(detach);

  return {
    currentMs,
    playing,
    speed,
    skipIdle,
    chosenTabId,
    skippedMs,
    viewport,
    timeline,
    activeSegment,
    coverage,
    attach,
    detach,
    seek,
    toggle,
    setSpeed,
    chooseTab,
  };
}

export type ReplayPlayer = ReturnType<typeof useReplayPlayer>;
