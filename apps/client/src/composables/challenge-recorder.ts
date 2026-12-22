import type { ReplayBatchUploadDto } from "@open-dpp/dto";
import { useEventListener } from "@vueuse/core";
import { computed, onBeforeUnmount, watch } from "vue";
import { CHALLENGE_REPLAY_TAB_KEY } from "../const.ts";
import apiClient from "../lib/api-client.ts";
import { statusOf } from "../lib/api-error-mapping.ts";
import { makeChallengeProgress } from "../lib/challenge-progress.ts";
import { recordReplay } from "../lib/replay-recording.ts";
import { type SegmentUpload, startSegmentUpload } from "../lib/replay-segment-upload.ts";
import { useChallengeSessionStore } from "../stores/challenge-session.ts";

/** How long one upload may take before it counts as failed, so its retries can give it up. */
const UPLOAD_TIMEOUT_MS = 15_000;

/** This tab's id, kept in `sessionStorage`: a reload keeps it, another tab gets its own. */
function tabId(): string {
  const kept = sessionStorage.getItem(CHALLENGE_REPLAY_TAB_KEY);
  if (kept) {
    return kept;
  }
  const created = crypto.randomUUID();
  sessionStorage.setItem(CHALLENGE_REPLAY_TAB_KEY, created);
  return created;
}

/** Uploads one batch and answers the HTTP status; rejects only when no answer came. */
async function sendBatch(batch: ReplayBatchUploadDto, { keepalive }: { keepalive: boolean }) {
  try {
    const { status } = await apiClient.dpp.challengeMode.uploadReplayBatch(batch, {
      keepalive,
      timeoutMs: UPLOAD_TIMEOUT_MS,
    });
    return status;
  } catch (error) {
    const status = statusOf(error);
    if (status === undefined) {
      throw error;
    }
    return status;
  }
}

/** rrweb's recorder, loaded only once a Challenge Session runs: most instances never run one. */
async function loadRecord() {
  try {
    return (await import("@rrweb/record")).record;
  } catch (error) {
    console.warn("Could not load the recorder for this Challenge Session", error);
    return undefined;
  }
}

/**
 * Records this tab for the Replay of the Challenge Session running in this browser, while the
 * component that calls it is mounted: the dock, so never on a `/challenge/…` page and never while
 * Challenge Mode is off.
 */
export function useChallengeRecorder(): void {
  const session = useChallengeSessionStore();
  /**
   * The session running in this browser, by its start; null while none runs. A new start in
   * another tab swaps it without an end in between.
   */
  const runningSession = computed(() =>
    session.isRunning && session.progress
      ? makeChallengeProgress(session.progress).sessionKey()
      : null,
  );
  /** The segment this page load records, and how to stop rrweb. */
  let recording: { segment: SegmentUpload; stop: () => void } | undefined;
  /** The dock is gone: this page load records no more. */
  let gone = false;
  /** The backend takes no more batches of the running session: its Replay is closed or cut off. */
  let refused = false;

  function stopRecording(): void {
    recording?.stop();
    recording = undefined;
  }

  async function start(): Promise<void> {
    const record = await loadRecord();
    if (!record || gone || refused || recording || !session.isRunning) {
      return;
    }
    const segment = startSegmentUpload({
      tabId: tabId(),
      segmentId: crypto.randomUUID(),
      send: sendBatch,
      // a segment with a hole cannot be played on: a new one starts with a fresh full snapshot
      onBroken: () => {
        if (recording?.segment === segment) {
          console.warn("A Replay batch could not be uploaded for a minute; recording anew");
          stopRecording();
          void start();
        }
      },
      onRefused: (reason) => {
        if (recording?.segment === segment) {
          console.warn(`This tab no longer records its Challenge Session: ${reason}`);
          refused = true;
          stopRecording();
        }
      },
    });
    // rrweb takes the page's full snapshot inside `record()`, so the segment may refuse it there
    recording = { segment, stop: () => {} };
    const stop = recordReplay(record, segment.add) ?? (() => {});
    if (recording?.segment === segment) {
      recording = { segment, stop };
    } else {
      stop();
    }
  }

  /**
   * The segment has ended: what is still held goes, unless the Participant withdrew, which
   * deleted the Replay.
   */
  function end(): void {
    const segment = recording?.segment;
    if (!segment) {
      return;
    }
    stopRecording();
    const withdrawn =
      session.progress !== null &&
      makeChallengeProgress(session.progress).endKind() === "withdrawn";
    if (withdrawn) {
      segment.discard();
    } else {
      segment.finish();
    }
  }

  watch(
    runningSession,
    (running) => {
      end();
      refused = false;
      if (running !== null) {
        void start();
      }
    },
    { immediate: true },
  );

  // the last moment a page is sure to see before it unloads; Safari may only send `pagehide`
  useEventListener(document, "visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      recording?.segment.pageHidden();
    }
  });
  useEventListener(window, "pagehide", () => recording?.segment.pageHidden());

  // the page load ends here for the recorder: a reload or another tab records its own segment
  onBeforeUnmount(() => {
    gone = true;
    end();
  });
}
