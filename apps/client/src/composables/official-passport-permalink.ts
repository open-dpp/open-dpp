import type { PermalinkPublicDto } from "@open-dpp/dto";
import { computed, type MaybeRefOrGetter, ref, toValue, watch } from "vue";
import apiClient from "../lib/api-client";

interface OfficialPassportPermalinkOptions {
  passportId: MaybeRefOrGetter<string | undefined>;
  /** The permalinks are loaded anew whenever this turns true. */
  visible: MaybeRefOrGetter<boolean | undefined>;
}

export function useOfficialPassportPermalink({
  passportId,
  visible,
}: OfficialPassportPermalinkOptions) {
  const permalinks = ref<PermalinkPublicDto[]>([]);

  watch(
    [() => toValue(passportId), () => toValue(visible)],
    async ([id, isVisible]) => {
      if (!id || !isVisible) return;
      const { data } = await apiClient.dpp.permalinks.getByPassport(id);
      permalinks.value = data;
    },
    { immediate: true },
  );

  const officialPermalink = computed(() =>
    permalinks.value.find((permalink) => permalink.isOfficial),
  );

  return { officialPermalink };
}
