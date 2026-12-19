// PROTOTYPE (wayfinder #1429, map #1413). Throwaway: one playhead over a whole Challenge Session,
// driving rrweb's bare Replayer one segment at a time (#1425: a Replay is a set of segments, one per
// page load per tab, and tabs overlap). Own controls instead of rrweb-player: translated labels,
// open-dpp's look, and segments of several tabs on one timeline, which rrweb-player can't do.
import { Replayer } from "@rrweb/replay";
import "@rrweb/replay/dist/style.css";
import { computed, onBeforeUnmount, ref, watch, type Ref } from "vue";
import {
  durationMs,
  fixture,
  recordingOf,
  type FixtureSegment,
  type ProtoSession,
} from "./replay-prototype-data.ts";

export type Coverage =
  | { kind: "playing"; segment: FixtureSegment }
  | { kind: "none" }
  | { kind: "gap"; fromMs: number; toMs: number }
  | { kind: "after-last"; fromMs: number; toMs: number }
  | { kind: "cut-off"; atMs: number };

const IDLE_MS = 12_000;
const INTERACTION_SOURCES = new Set([1, 2, 3, 5, 6]); // mouse move, click, scroll, input, touch

export function useReplayPlayer(session: Ref<ProtoSession | null | undefined>) {
  const currentMs = ref(0);
  const playing = ref(false);
  const speed = ref(1);
  const skipIdle = ref(true);
  const pinnedTab = ref<number | null>(null);
  const skippedMs = ref<number | null>(null);
  const viewport = ref({ width: 1440, height: 900 });

  const recording = computed(() =>
    session.value
      ? recordingOf(session.value, fixture.value)
      : { segments: [], cutOffMs: null, bytes: 0 },
  );
  const segments = computed(() => recording.value.segments);
  const duration = computed(() => (session.value ? durationMs(session.value) : 0));
  const tabs = computed(() => [...new Set(segments.value.map((s) => s.tab))].sort());
  const ready = computed(() => fixture.value !== null);

  const idleSpans = computed(() => {
    const times = segments.value
      .flatMap((s) => s.events)
      .filter((e) => e.type === 3 && INTERACTION_SOURCES.has(Number(e.data.source)))
      .map((e) => e.timestamp)
      .sort((a, b) => a - b);
    return times.slice(1).flatMap((t, i) => {
      const previous = times[i] ?? t;
      return t - previous > IDLE_MS ? [{ fromMs: previous + 2_000, toMs: t - 1_500 }] : [];
    });
  });

  function segmentAt(ms: number): FixtureSegment | null {
    const covering = segments.value.filter((s) => s.startMs <= ms && ms <= s.endMs);
    if (!covering.length) return null;
    const pinned = covering.find((s) => s.tab === pinnedTab.value);
    return pinned ?? covering.reduce((a, b) => (b.startMs > a.startMs ? b : a));
  }

  const activeSegment = computed(() => segmentAt(currentMs.value));

  const coverage = computed<Coverage>(() => {
    const segment = activeSegment.value;
    if (segment) return { kind: "playing", segment };
    if (!segments.value.length) return { kind: "none" };
    const cutOff = recording.value.cutOffMs;
    if (cutOff !== null && currentMs.value >= cutOff) return { kind: "cut-off", atMs: cutOff };
    const before = segments.value.filter((s) => s.endMs < currentMs.value);
    const fromMs = before.length ? Math.max(...before.map((s) => s.endMs)) : 0;
    const after = segments.value.filter((s) => s.startMs > currentMs.value);
    return after.length
      ? { kind: "gap", fromMs, toMs: Math.min(...after.map((s) => s.startMs)) }
      : { kind: "after-last", fromMs, toMs: duration.value };
  });

  let host: HTMLElement | null = null;
  let replayer: Replayer | null = null;
  let replayerSegment: string | null = null;
  let observer: ResizeObserver | null = null;
  let frame = 0;
  let lastFrame = 0;
  let noticeTimer: ReturnType<typeof setTimeout> | undefined;

  function applyScale() {
    const wrapper = host?.querySelector<HTMLElement>(".replayer-wrapper");
    if (!host || !wrapper) return;
    const scale = host.clientWidth / viewport.value.width;
    wrapper.style.transform = `scale(${scale})`;
    wrapper.style.transformOrigin = "top left";
  }

  function destroyReplayer() {
    replayer?.destroy();
    replayer = null;
    replayerSegment = null;
    host?.replaceChildren();
  }

  function replayerFor(segment: FixtureSegment): Replayer | null {
    if (!host) return null;
    if (replayer && replayerSegment === segment.id) return replayer;
    destroyReplayer();
    const meta = segment.events.find((e) => e.type === 4);
    if (meta) viewport.value = { width: Number(meta.data.width), height: Number(meta.data.height) };
    // The events are untrusted input from the Participant (#1425): rrweb's sandboxed iframe, no canvas
    replayer = new Replayer(segment.events as never, {
      root: host,
      mouseTail: false,
      skipInactive: false,
      showWarning: false,
      triggerFocus: false,
      UNSAFE_replayCanvas: false,
      speed: speed.value,
    });
    replayerSegment = segment.id;
    applyScale();
    return replayer;
  }

  function sync() {
    const segment = activeSegment.value;
    if (!segment) {
      replayer?.pause();
      return;
    }
    const target = replayerFor(segment);
    const offset = currentMs.value - segment.startMs;
    if (playing.value) target?.play(offset);
    else target?.pause(offset);
  }

  function showSkipped(ms: number) {
    skippedMs.value = ms;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => (skippedMs.value = null), 2_500);
  }

  function advance(from: number, dt: number): { next: number; jumped: boolean } {
    const next = from + dt * speed.value;
    if (next >= duration.value) return { next: duration.value, jumped: true };
    if (!skipIdle.value) return { next, jumped: false };
    const idle = idleSpans.value.find((s) => next > s.fromMs && next < s.toMs);
    if (idle) {
      showSkipped(idle.toMs - next);
      return { next: idle.toMs, jumped: true };
    }
    if (!segmentAt(next) && segments.value.length) {
      const upcoming = segments.value.filter((s) => s.startMs > next).map((s) => s.startMs);
      const target = upcoming.length ? Math.min(...upcoming) : duration.value;
      if (target - next > 3_000) {
        showSkipped(target - next);
        return { next: target, jumped: true };
      }
    }
    return { next, jumped: false };
  }

  function tick(now: number) {
    const dt = lastFrame ? now - lastFrame : 0;
    lastFrame = now;
    if (playing.value && ready.value) {
      const before = activeSegment.value?.id;
      const { next, jumped } = advance(currentMs.value, dt);
      currentMs.value = next;
      if (next >= duration.value) playing.value = false;
      if (jumped || activeSegment.value?.id !== before) sync();
    }
    frame = requestAnimationFrame(tick);
  }

  function attach(element: HTMLElement) {
    host = element;
    observer = new ResizeObserver(applyScale);
    observer.observe(element);
    frame = requestAnimationFrame(tick);
    if (ready.value && currentMs.value === 0) currentMs.value = firstFrameMs();
    sync();
  }

  function detach() {
    cancelAnimationFrame(frame);
    observer?.disconnect();
    destroyReplayer();
    host = null;
  }

  // open on the first picture, not on the hand-over gap before the first segment
  function firstFrameMs(): number {
    const starts = segments.value.map((s) => s.startMs);
    return starts.length ? Math.min(...starts) : 0;
  }

  function seek(ms: number) {
    currentMs.value = Math.min(Math.max(0, ms), duration.value);
    sync();
  }

  function toggle() {
    if (!playing.value && currentMs.value >= duration.value) currentMs.value = firstFrameMs();
    playing.value = !playing.value;
    lastFrame = 0;
    sync();
  }

  function setSpeed(value: number) {
    speed.value = value;
    replayer?.setConfig({ speed: value });
  }

  function pinTab(tab: number | null) {
    pinnedTab.value = tab;
    sync();
  }

  watch(
    () => session.value?.id,
    () => {
      playing.value = false;
      pinnedTab.value = null;
      currentMs.value = firstFrameMs();
      destroyReplayer();
      sync();
    },
  );
  watch(ready, () => {
    currentMs.value = firstFrameMs();
    sync();
  });
  onBeforeUnmount(detach);

  return {
    currentMs,
    playing,
    speed,
    skipIdle,
    pinnedTab,
    skippedMs,
    viewport,
    recording,
    segments,
    duration,
    tabs,
    ready,
    activeSegment,
    coverage,
    attach,
    detach,
    seek,
    toggle,
    setSpeed,
    pinTab,
  };
}

export type ReplayPlayer = ReturnType<typeof useReplayPlayer>;
