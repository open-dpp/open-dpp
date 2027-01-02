<script setup lang="ts">
import { DigitalProductDocumentStatusDto, type DigitalProductDocumentDto } from "@open-dpp/dto";
import { useI18n } from "vue-i18n";
import { computed, ref } from "vue";
import {
  DigitalProductDocumentType,
  type DigitalProductDocumentTypeType,
} from "../../lib/digital-product-document.ts";
import { useDigitalProductDocument } from "../../composables/digital-product-document.ts";
import { useRouterUtils } from "../../composables/router-utils.ts";
import { useRoute, useRouter } from "vue-router";

const { t } = useI18n();

const model = defineModel<DigitalProductDocumentDto>({ required: true });

const props = defineProps<{
  type: DigitalProductDocumentTypeType;
}>();
const { goToParent } = useRouterUtils();
const { publishWithConfirmation, archive, restore, deleteDPD, fetchById } =
  useDigitalProductDocument(props.type);
const route = useRoute();
const router = useRouter();

async function fetchDPD(id: string) {
  try {
    const data = await fetchById(id);
    if (data) {
      model.value = data;
    }
  } catch {}
}

const qrCodeDialogVisible = ref<boolean>(false);

async function onDeleteButtonClicked(item: DigitalProductDocumentDto) {
  await deleteDPD(item.id, async () => {
    await goToParent();
  });
}

async function onArchiveButtonClicked(item: DigitalProductDocumentDto) {
  await archive(item.id);
  await fetchDPD(item.id);
}

async function onRestoreButtonClicked(item: DigitalProductDocumentDto) {
  await restore(item.id);
  await fetchDPD(item.id);
}

function onPublishButtonClicked(item: DigitalProductDocumentDto) {
  publishWithConfirmation(item.id, () => fetchDPD(item.id));
}

async function navigateToActivityHistory() {
  await router.push(`${route.path}/activities`);
}

async function navigateTo(routeName: string, passportId: string) {
  await router.push({
    name: routeName,
    params: { organizationId: route.params.organizationId, passportId },
  });
}

const status = computed(() => model.value?.lastStatusChange.currentStatus);

const permalinkActions = computed(() => [
  {
    label: t("permalink.list.label", 2),
    icon: "icon-[mingcute--link-line]",
    command: () => {
      if (model.value?.id) {
        navigateTo("passportPermalinks", model.value.id);
      }
    },
  },
  {
    label: t("uniqueProductIdentifiers.label", 2),
    icon: "icon-[mingcute--barcode-line]",
    command: () => {
      if (model.value?.id) {
        navigateTo("passportUniqueProductIdentifiers", model.value.id);
      }
    },
  },
]);
</script>

<template>
  <div class="card">
    <Toolbar v-if="status && model">
      <template #start>
        <div class="flex gap-2">
          <Button
            v-if="status === DigitalProductDocumentStatusDto.Draft"
            icon="icon-[mingcute--delete-2-line]"
            severity="danger"
            text
            :aria-label="t('common.remove')"
            v-tooltip.bottom="t('common.remove')"
            @click="onDeleteButtonClicked(model)"
          />
          <Button
            v-if="
              status === DigitalProductDocumentStatusDto.Draft ||
              status === DigitalProductDocumentStatusDto.Published
            "
            icon="icon-[mingcute--folder-open-line]"
            severity="secondary"
            text
            :aria-label="t('status.archive')"
            v-tooltip.bottom="t('status.archive')"
            @click="onArchiveButtonClicked(model)"
          />
          <Button
            v-if="status === DigitalProductDocumentStatusDto.Archived"
            icon="icon-[mingcute--back-line]"
            severity="secondary"
            text
            :aria-label="t('status.restore')"
            v-tooltip.bottom="t('status.restore')"
            @click="onRestoreButtonClicked(model)"
          />
          <Button
            icon="icon-[mingcute--history-anticlockwise-line]"
            text
            severity="secondary"
            :aria-label="t('activityHistory.label')"
            v-tooltip.bottom="t('activityHistory.label')"
            @click="navigateToActivityHistory"
          />
        </div>
      </template>
      <template #center>
        <div class="flex items-center gap-2">
          <Tag severity="contrast">{{ t(`status.${status.toLowerCase()}`) }}</Tag>
        </div>
      </template>
      <template #end>
        <div class="flex items-center gap-2">
          <Button
            v-if="status === DigitalProductDocumentStatusDto.Draft"
            icon="icon-[mingcute--announcement-line]"
            severity="secondary"
            :label="t('status.publish')"
            @click="onPublishButtonClicked(model)"
          />
          <SplitButton
            v-if="type === DigitalProductDocumentType.Passport"
            icon="icon-[mingcute--qrcode-line]"
            severity="primary"
            :label="t('common.qrCode')"
            :model="permalinkActions"
            @click="qrCodeDialogVisible = true"
          />
        </div>
      </template>
    </Toolbar>
  </div>
  <PassportQrCodeDialog
    v-if="type === DigitalProductDocumentType.Passport && model"
    v-model:visible="qrCodeDialogVisible"
    :passportId="model.id"
    :status="status"
    @publish="onPublishButtonClicked(model)"
  />
</template>
