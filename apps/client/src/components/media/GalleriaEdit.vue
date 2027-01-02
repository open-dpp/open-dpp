<script setup lang="ts">
import type { MediaInfo } from "./MediaInfo.interface.ts";
import { ref } from "vue";
import { useI18n } from "vue-i18n";
import MediaModal from "./MediaModal.vue";
import type { MediaFileCollectionItem } from "../../composables/media-file.ts";

const props = defineProps<{ title?: string }>();
const emits = defineEmits<{
  (e: "addImage", images: MediaInfo): void;
  (e: "removeImage", image: MediaInfo): void;
  (e: "moveImage", image: MediaInfo, newPosition: number): void;
  (e: "modifyImage", image: MediaInfo, newMediaInfo: MediaInfo): void;
}>();
const { t } = useI18n();
const images = defineModel<MediaFileCollectionItem[]>();
const openMediaModal = ref(false);
const imageToModify = ref<MediaInfo | null>(null);

function isFirst(index: number) {
  return index === 0;
}

function isLast(index: number) {
  if (!images.value) {
    return false;
  }
  return index === images.value.length - 1;
}

function onMediaModalConfirm(images: Array<MediaInfo>) {
  if (images.length > 0 && images[0]) {
    if (imageToModify.value) {
      emits("modifyImage", imageToModify.value, images[0]);
      imageToModify.value = null;
    } else {
      emits("addImage", images[0]);
    }
    openMediaModal.value = false;
  }
}

function onModifyImage(image: MediaInfo) {
  imageToModify.value = image;
  openMediaModal.value = true;
}

function onMoveImageUp(image: MediaInfo) {
  if (images.value) {
    const index = images.value.findIndex((i) => i.mediaInfo.id === image.id);
    if (index > 0) {
      emits("moveImage", image, index - 1);
    }
  }
}
function onMoveImageDown(image: MediaInfo) {
  if (images.value) {
    const index = images.value.findIndex((i) => i.mediaInfo.id === image.id);
    if (index > -1 && index < images.value?.length - 1) {
      emits("moveImage", image, index + 1);
    }
  }
}
</script>

<template>
  <div>
    <DataTable :value="images">
      <template #header>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h3 class="text-xl font-bold">{{ props.title ?? t("media.media") }}</h3>
          <Button
            data-cy="add-image"
            data-testid="galleria-add-image"
            :aria-label="t('common.add')"
            icon="icon-[mingcute--add-line]"
            rounded
            raised
            @click="openMediaModal = true"
          />
        </div>
      </template>
      <Column field="mediaInfo.title" :header="t('media.title')">
        <template #body="{ data, index }">
          <span v-if="!data.deleted">{{ data.mediaInfo.title }}</span>
          <span class="text-red-600" v-else>{{ t("media.deletedFile") }}</span>
        </template>
      </Column>
      <Column :header="t('media.preview')">
        <template #body="slotProps">
          <Image :src="slotProps.data.url" preview width="100px" />
        </template>
      </Column>
      <Column class="w-44 text-end! align-middle!">
        <template #body="{ data, index }">
          <div class="flex items-center justify-end gap-2 rounded-md">
            <Button
              icon="icon-[mingcute--pencil-line]"
              :data-cy="`modify-media-${data.mediaInfo.id}`"
              :aria-label="t('common.edit')"
              severity="primary"
              rounded
              @click="onModifyImage(data.mediaInfo)"
            />
            <Button
              icon="icon-[mingcute--up-line]"
              :data-cy="`move-media-${data.mediaInfo.id}-up`"
              :aria-label="t('common.moveUp')"
              severity="secondary"
              :disabled="isFirst(index)"
              rounded
              @click="onMoveImageUp(data.mediaInfo)"
            />
            <Button
              icon="icon-[mingcute--down-line]"
              :data-cy="`move-media-${data.mediaInfo.id}-down`"
              :aria-label="t('common.moveDown')"
              severity="secondary"
              :disabled="isLast(index)"
              rounded
              @click="onMoveImageDown(data.mediaInfo)"
            />
            <Button
              icon="icon-[mingcute--delete-2-line]"
              :data-cy="`delete-media-${data.mediaInfo.id}`"
              :aria-label="t('common.remove')"
              severity="danger"
              rounded
              @click="emits('removeImage', data.mediaInfo)"
            />
          </div>
        </template>
      </Column>
    </DataTable>
    <MediaModal v-if="openMediaModal" v-model="openMediaModal" @confirm="onMediaModalConfirm" />
  </div>
</template>
