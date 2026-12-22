<script lang="ts" setup>
import type { MediaInfo } from "../../media/MediaInfo.interface.ts";
import { ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useMediaFile } from "../../../composables/media-file.ts";
import { EMPTY_FILE_CONTENT_TYPE } from "../../../lib/submodel-element.ts";
import MediaModal from "../../media/MediaModal.vue";
import MediaPreview from "../../media/MediaPreview.vue";
import FileFieldActions from "./FileFieldActions.vue";

const props = defineProps<{ disabled?: boolean }>();
const mediaInfoId = defineModel<string | null>();
const contentType = defineModel<string>("contentType");
const { t } = useI18n();

const { download, clear, mediaInfo, notFound } = useMediaFile();
const openFileModal = ref<boolean>(false);

watch(
  () => mediaInfoId.value,
  async (newMediaInfoId) => {
    if (newMediaInfoId) {
      try {
        await download(newMediaInfoId);
      } catch (e) {
        notFound.value = true;
      }
    } else {
      clear();
    }
  },
  { immediate: true },
);

/**
 * Empties the field. The file itself stays in the media library. The content type is set
 * first: a table cell saves as soon as the value changes and must already carry it.
 */
function removeFile() {
  contentType.value = EMPTY_FILE_CONTENT_TYPE;
  mediaInfoId.value = null;
}

async function updateFileFromModal(items: Array<MediaInfo>) {
  if (items.length === 0) {
    openFileModal.value = false;
    return;
  }
  if (items.length > 0) {
    const newMediaInfo = items[0] as MediaInfo;
    contentType.value = newMediaInfo.mimeType;
    mediaInfoId.value = newMediaInfo.id;
    openFileModal.value = false;
  }
}
</script>

<template>
  <div>
    <div class="group mb-4 min-w-0 grow text-base" style="position: relative">
      <div class="mb-1.5 flex flex-col items-start justify-start last:mb-0">
        <div
          class="flex w-full flex-row gap-4 rounded-md border-0 p-2 shadow-xs ring-1 ring-gray-300 ring-inset"
        >
          <div v-if="mediaInfo" class="flex max-w-full flex-col gap-4">
            <div class="flex w-full flex-row justify-between gap-4">
              <!-- A square that widens under a long file name and narrows in a tight column -->
              <div class="h-48 w-48 min-w-0 grow">
                <MediaPreview :media="mediaInfo" class="h-full" />
              </div>
              <FileFieldActions
                stacked
                removable
                :disabled="props.disabled"
                @edit="openFileModal = true"
                @remove="removeFile"
              />
            </div>
            <div class="text-ink-muted my-auto max-w-full truncate text-sm" data-replay-mask>
              {{ mediaInfo.title }}
            </div>
          </div>
          <div v-else-if="notFound === true" class="flex w-full flex-row justify-between gap-4">
            <div class="my-auto text-red-600">
              {{ t("media.deletedFile") }}
            </div>
            <FileFieldActions
              removable
              :disabled="props.disabled"
              @edit="openFileModal = true"
              @remove="removeFile"
            />
          </div>
          <div v-else class="flex w-full flex-row justify-between gap-4">
            <div class="text-ink-muted my-auto">
              {{ t("file.noSelection") }}
            </div>
            <FileFieldActions :disabled="props.disabled" @edit="openFileModal = true" />
          </div>
        </div>
      </div>
      <MediaModal v-model="openFileModal" @confirm="(items) => updateFileFromModal(items)" />
    </div>
  </div>
</template>
