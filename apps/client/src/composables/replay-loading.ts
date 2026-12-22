import type { AccessCodeChallengeSessionDto, ReplayEventDto } from "@open-dpp/dto";
import { useAsyncState } from "@vueuse/core";
import { type Ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import apiClient from "../lib/api-client.ts";
import { makeReplayTimeline } from "../lib/replay-timeline.ts";
import { useErrorHandlingStore } from "../stores/error.handling.ts";
import type { LoadedReplay } from "./replay-player.ts";

/**
 * The Replay of the watched Challenge Session with every segment's events, loaded at once when
 * the Watch dialog opens: skipping idle time and the lanes need all of them. One request per
 * segment, gzip-compressed by the backend.
 */
export function useReplayLoading(session: Readonly<Ref<AccessCodeChallengeSessionDto | null>>) {
  const { t } = useI18n();
  const errorHandlingStore = useErrorHandlingStore();

  const {
    state: replay,
    isLoading: loading,
    isReady: loaded,
    execute,
  } = useAsyncState(
    async (watched: AccessCodeChallengeSessionDto): Promise<LoadedReplay> => {
      // nothing arrived, so there is no segment and no cut-off to ask for
      if (!watched.recorded) {
        return {
          timeline: makeReplayTimeline(watched, { segments: [], cutOff: null }),
          events: new Map(),
        };
      }
      const { data } = await apiClient.dpp.challengeMode.getReplay(watched.id);
      const events = await Promise.all(
        data.segments.map(async (segment): Promise<[string, ReplayEventDto[]]> => [
          segment.id,
          (await apiClient.dpp.challengeMode.getReplaySegmentEvents(watched.id, segment.id)).data,
        ]),
      );
      const eventsBySegment = new Map(events);
      return {
        timeline: makeReplayTimeline(watched, data, eventsBySegment),
        events: eventsBySegment,
      };
    },
    null,
    {
      immediate: false,
      onError: (error) =>
        errorHandlingStore.logErrorWithNotification(
          t("challengeMode.admin.replay.loadError"),
          error,
        ),
    },
  );

  watch(
    () => session.value?.id,
    () => {
      if (session.value) {
        void execute(0, session.value);
      }
    },
    { immediate: true },
  );

  return { replay, loading, loaded };
}
