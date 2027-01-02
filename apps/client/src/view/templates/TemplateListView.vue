<script lang="ts" setup>
import { DOCUMENTS_PER_PAGE } from "../../lib/pagination.ts";
import {
  type PagingParamsDto,
  type DigitalProductDocumentDto,
  DigitalProductDocumentStatusDto,
} from "@open-dpp/dto";
import { onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import DigitalProductDocumentTable from "../../components/digital-product-document/DigitalProductDocumentTable.vue";
import TemplateCreateDialog from "../../components/template/TemplateCreateDialog.vue";
import { useExportImport } from "../../composables/export-import.ts";
import { useTemplates } from "../../composables/templates.ts";
import apiClient from "../../lib/api-client.ts";
import { usePagination } from "../../composables/pagination.ts";
import DigitalProductDocumentFilterBar from "../../components/digital-product-document/DigitalProductDocumentFilterBar.vue";
import { useDigitalProductDocumentListFilter } from "../../composables/digital-product-document-list-filter.ts";
import DigitalProductDocumentStatusChangeMenu from "../../components/digital-product-document/DigitalProductDocumentStatusChangeMenu.vue";
import { useDigitalProductDocument } from "../../composables/digital-product-document.ts";
import { DigitalProductDocumentType } from "../../lib/digital-product-document.ts";

const route = useRoute();
const router = useRouter();

function changeQueryParams(newQuery: Record<string, string | undefined>) {
  router.replace({
    query: {
      ...route.query,
      ...newQuery,
    },
  });
}

const {
  createTemplate,
  templates,
  loading,
  fetchTemplates,
  importingOfficialTemplates,
  importOfficialTemplates,
  copyTemplate,
} = useTemplates();

const { deleteDPD, publishWithConfirmation, restore, archive } = useDigitalProductDocument(
  DigitalProductDocumentType.Template,
);

const { status, period, filter, hasActiveFilters, setStatus, setPeriod, reset } =
  useDigitalProductDocumentListFilter();

function fetchCallback(pagingParams: PagingParamsDto) {
  return fetchTemplates(pagingParams, filter.value);
}
const {
  resetCursor,
  hasPrevious,
  hasNext,
  previousPage,
  nextPage,
  currentPage,
  reloadCurrentPage,
  totalCount,
} = usePagination({
  initialCursor: route.query.cursor ? String(route.query.cursor) : undefined,
  limit: DOCUMENTS_PER_PAGE,
  fetchCallback,
  changeQueryParams,
});

const { t } = useI18n();

const createDialogVisible = ref(false);

const {
  importing: importingTemplate,
  exportItem: exportTemplate,
  onFileSelect: onTemplateFileSelect,
} = useExportImport({
  exportFn: async (id) => {
    const response = await apiClient.dpp.templates.export(id);
    return response.data;
  },
  importFn: async (json) => {
    const response = await apiClient.dpp.templates.import(json);
    await router.push(`${route.path}/${response.data.id}`);
  },
  filenamePrefix: "template",
  exportErrorKey: "common.templateExportFailed",
  importErrorKey: "common.templateImportFailed",
});

async function onDeleteButtonClicked(item: DigitalProductDocumentDto) {
  await deleteDPD(item.id, reloadCurrentPage);
}

function onPublishButtonClicked(item: DigitalProductDocumentDto) {
  publishWithConfirmation(item.id, reloadCurrentPage);
}

async function onArchiveButtonClicked(item: DigitalProductDocumentDto) {
  await archive(item.id);
  await reloadCurrentPage();
}

async function onRestoreButtonClicked(item: DigitalProductDocumentDto) {
  await restore(item.id);
  await reloadCurrentPage();
}

async function onCopyButtonClicked(item: DigitalProductDocumentDto) {
  await copyTemplate(item.id);
}

async function onFilterChange(applyChange: () => Promise<void>) {
  await applyChange();
  await resetCursor();
}

function isArchived(item: DigitalProductDocumentDto) {
  return item.lastStatusChange.currentStatus === DigitalProductDocumentStatusDto.Archived;
}

async function onImportOfficialTemplatesClicked() {
  await importOfficialTemplates();
  await reloadCurrentPage();
}

onMounted(async () => {
  await nextPage();
});
</script>

<template>
  <DigitalProductDocumentTable
    key="templates-list"
    :has-previous="hasPrevious"
    :has-next="hasNext"
    :current-page="currentPage"
    :total-count="totalCount"
    :items="templates ? templates.result : []"
    :loading="loading"
    :title="t('templates.label', 2)"
    @reset-cursor="resetCursor"
    @create="createDialogVisible = true"
    @next-page="nextPage"
    @previous-page="previousPage"
  >
    <template #filters>
      <DigitalProductDocumentFilterBar
        :status="status"
        :period="period"
        :has-active-filters="hasActiveFilters"
        @update:status="(value) => onFilterChange(() => setStatus(value))"
        @update:period="(value) => onFilterChange(() => setPeriod(value))"
        @reset="onFilterChange(reset)"
      />
    </template>
    <template #headerActions>
      <Button :label="t('common.add')" @click="createDialogVisible = true" />
      <FileUpload
        mode="basic"
        :auto="true"
        accept=".json"
        :choose-label="t('common.import')"
        :disabled="importingTemplate"
        custom-upload
        @select="onTemplateFileSelect"
      />
      <Button
        :label="t('templates.importOfficial')"
        severity="secondary"
        :loading="importingOfficialTemplates"
        @click="onImportOfficialTemplatesClicked"
      />
    </template>
    <template #actions="{ item, goToItem }">
      <Button
        v-if="!isArchived(item)"
        icon="pi pi-pencil"
        severity="primary"
        :aria-label="t('common.edit')"
        :title="t('common.edit')"
        @click="goToItem(item)"
      />
      <Button
        v-if="isArchived(item)"
        icon="pi pi-eye"
        severity="primary"
        :aria-label="t('common.view')"
        :title="t('common.view')"
        @click="goToItem(item)"
      />
      <Button
        icon="pi pi-copy"
        severity="secondary"
        :aria-label="t('common.copyTemplate')"
        :title="t('common.copyTemplate')"
        data-cy="copy-template"
        @click="onCopyButtonClicked(item)"
      />
      <Button
        icon="pi pi-download"
        severity="secondary"
        :aria-label="t('common.exportTemplate')"
        :title="t('common.exportTemplate')"
        @click="exportTemplate(item.id)"
      />
      <DigitalProductDocumentStatusChangeMenu
        :item="item"
        @on-delete-clicked="onDeleteButtonClicked"
        @on-publish-clicked="onPublishButtonClicked"
        @on-archive-clicked="onArchiveButtonClicked"
        @on-restore-clicked="onRestoreButtonClicked"
      />
    </template>
  </DigitalProductDocumentTable>
  <TemplateCreateDialog
    v-if="createDialogVisible"
    v-model="createDialogVisible"
    :create-template="createTemplate"
  />
</template>
