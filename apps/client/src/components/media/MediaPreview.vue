<script lang="ts" setup>
import type { MediaInfo } from "./MediaInfo.interface";
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useMediaStore } from "../../stores/media";
import RingLoader from "../navigation/RingLoader.vue";

const props = withDefaults(
  defineProps<{
    media: MediaInfo;
    showType?: boolean;
    preview?: boolean;
    objectUrl?: string | null;
  }>(),
  { preview: true },
);
const { t } = useI18n();
const mediaStore = useMediaStore();

// When a parent passes objectUrl (e.g. the permalink-gated MediaFieldView on the public page), use
// it directly and never fetch by bare id — /media/:id is authenticated. The parent owns that URL's
// lifecycle, so we must not revoke it here.
const usesProvidedUrl = computed(() => props.objectUrl !== undefined);
const internalUrl = ref<string | null>(null);
const loading = ref<boolean>(!usesProvidedUrl.value);
const url = computed(() => (usesProvidedUrl.value ? (props.objectUrl ?? null) : internalUrl.value));

async function loadMedia(media: MediaInfo) {
  if (usesProvidedUrl.value) {
    return;
  }
  loading.value = true;
  if (internalUrl.value) {
    URL.revokeObjectURL(internalUrl.value);
    internalUrl.value = null;
  }
  const blob = await mediaStore.downloadMedia(media.id);
  if (blob) {
    internalUrl.value = URL.createObjectURL(blob);
  }
  loading.value = false;
}

onMounted(async () => {
  await loadMedia(props.media);
});

onUnmounted(() => {
  if (internalUrl.value) {
    URL.revokeObjectURL(internalUrl.value);
  }
});

watch(
  () => props.media,
  async (newValue) => {
    await loadMedia(newValue);
  },
  { deep: true },
);
</script>

<template>
  <div
    class="relative flex min-h-[160px] w-full items-center justify-center overflow-hidden rounded border border-gray-200 bg-gray-50"
    data-testid="media-preview"
  >
    <!--
      The box has no height class of its own: the caller passes one (`h-48`, `h-full`, ...). A
      second height utility here would compete with it, and the order of the stylesheet would
      decide which one wins.
    -->
    <div v-if="loading" class="mx-auto my-auto">
      <RingLoader />
    </div>
    <Image
      v-else-if="url && media.mimeType.startsWith('image/')"
      class="flex h-full w-full items-center justify-center"
      image-class="max-w-full max-h-full object-contain"
      :src="url"
      :alt="media.title || ''"
      :preview="props.preview"
    />
    <div v-else class="flex h-full w-full items-center justify-center text-gray-400">
      <span
        v-if="media.mimeType.startsWith('image/')"
        class="icon-[mingcute--pic-line] h-1/3 w-1/3 mask-contain mask-center"
        aria-hidden="true"
      />
      <span
        v-else-if="media.mimeType.startsWith('video/')"
        class="icon-[mingcute--video-line] h-1/3 w-1/3 mask-contain mask-center"
        aria-hidden="true"
      />
      <span
        v-else
        class="icon-[mingcute--document-line] h-1/3 w-1/3 mask-contain mask-center"
        aria-hidden="true"
      />
    </div>
    <div
      v-if="url === null && !loading"
      class="absolute top-1 right-1 z-10 max-w-[80%] rounded bg-red-500 px-2 py-1 text-xs text-white shadow-sm"
    >
      <div class="flex flex-row items-center justify-center gap-1">
        <span class="icon-[mingcute--alert-fill] h-3 w-3" aria-hidden="true" />
        <span class="truncate">{{ t("file.notFound") }}</span>
      </div>
    </div>
    <div
      v-if="showType"
      class="bg-primary-500 absolute right-1 bottom-1 z-10 rounded px-2 py-0.5 text-xs text-white shadow-sm"
    >
      <div>
        {{ media.mimeType.substring(media.mimeType.indexOf("/") + 1) }}
      </div>
    </div>
  </div>
</template>
