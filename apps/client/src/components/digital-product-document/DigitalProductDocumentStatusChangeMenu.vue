<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { DigitalProductDocumentStatusDto, type DigitalProductDocumentDto } from "@open-dpp/dto";
import type { MenuItem } from "primevue/menuitem";

const props = defineProps<{
  item: DigitalProductDocumentDto;
}>();

const emits = defineEmits<{
  (e: "onDeleteClicked", item: DigitalProductDocumentDto): void;
  (e: "onPublishClicked", item: DigitalProductDocumentDto): void;
  (e: "onArchiveClicked", item: DigitalProductDocumentDto): void;
  (e: "onRestoreClicked", item: DigitalProductDocumentDto): void;
}>();
const menu = ref();
const { t } = useI18n();

const items = computed<MenuItem[]>(() => {
  const currentStatus = props.item.lastStatusChange.currentStatus;

  const restoreMenuItem = {
    label: t("status.restore"),
    icon: "icon-[mingcute--back-line]",
    command: () => emits("onRestoreClicked", props.item),
  };

  const archiveMenuItem = {
    label: t("status.archive"),
    icon: "icon-[mingcute--folder-open-line]",
    command: () => emits("onArchiveClicked", props.item),
  };

  if (currentStatus === DigitalProductDocumentStatusDto.Published) {
    return [archiveMenuItem];
  } else if (currentStatus === DigitalProductDocumentStatusDto.Archived) {
    return [restoreMenuItem];
  } else {
    return [
      {
        label: t("status.publish"),
        icon: "icon-[mingcute--announcement-line]",
        command: () => emits("onPublishClicked", props.item),
      },
      archiveMenuItem,
      {
        label: t("common.remove"),
        icon: "icon-[mingcute--delete-2-line]",
        command: () => emits("onDeleteClicked", props.item),
      },
    ];
  }
});
const toggle = (event: PointerEvent) => {
  menu.value.toggle(event);
};
</script>

<template>
  <div class="card flex justify-center">
    <Button
      severity="secondary"
      type="button"
      icon="icon-[mingcute--more-2-line]"
      @click="toggle"
      aria-haspopup="true"
      :aria-controls="`select-status-menu-for-id-${item.id}`"
    />
    <Menu ref="menu" :id="`select-status-menu-for-id-${item.id}`" :model="items" :popup="true" />
  </div>
</template>
