<script lang="ts" setup>
import type { SubmodelElementCollectionResponseDto } from "@open-dpp/dto";
import { ChevronLeftIcon } from "@heroicons/vue/16/solid";
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute } from "vue-router";
import { usePresentationLanguage } from "../../composables/presentation-language.ts";
import NestedTableCell from "./NestedTableCell.vue";
import SubmodelElementValue from "./SubmodelElementValue.vue";
import TableColumnHeader from "./TableColumnHeader.vue";
import {
  buildColumns,
  buildGroupHeaders,
  buildRows,
  hasGroupColumns,
} from "../../lib/presentation/table.ts";
import {
  buildTableQuery,
  parseTableSteps,
  resolveNestedTablePath,
} from "../../lib/presentation/nested-table-path.ts";

const { content, path } = defineProps<{
  content: SubmodelElementCollectionResponseDto[];
  path?: string;
}>();

const { locale, t } = useI18n();
const route = useRoute();
const presentationLanguage = usePresentationLanguage();
// The language of the passport's content; the UI language only knows the app's own languages.
const contentLanguage = computed(() => presentationLanguage?.value ?? locale.value);

const activeSteps = computed(() => parseTableSteps(path ?? "", route.query.table));
const resolved = computed(() => resolveNestedTablePath(content, activeSteps.value));
const displayedContent = computed(() => resolved.value.content);
const isNested = computed(() => resolved.value.resolvedSteps.length > 0);

/**
 * Flatten resolve steps to dot a separated path
 */
const flattenPath = computed(() =>
  resolved.value.resolvedSteps.reduce(
    (acc: string | undefined, step) => (acc ? `${acc}.${step.field}` : acc),
    path,
  ),
);

const columns = computed(() => buildColumns(displayedContent.value, contentLanguage.value));
const rows = computed(() => buildRows(displayedContent.value, contentLanguage.value));
const hasGroups = computed(() => hasGroupColumns(displayedContent.value));
const groupHeaders = computed(() =>
  buildGroupHeaders(displayedContent.value, contentLanguage.value),
);
const hash = computed<string | undefined>(() => {
  if (route.hash) {
    return route.hash;
  } else if (path) {
    const pathSegments = path.split(".");
    if (pathSegments[0]) {
      return `#${pathSegments[0]}`;
    }
  }
});

function cellPath(field: string): string | undefined {
  return flattenPath.value ? `${flattenPath.value}.${field}` : undefined;
}

function drillInQuery(field: string, rowIndex: number) {
  const rowIdShort = displayedContent.value[rowIndex]?.idShort;
  if (!path || !rowIdShort) return route.query;
  return buildTableQuery(route.query, path, [
    ...resolved.value.resolvedSteps,
    { field, rowIdShort },
  ]);
}

const parentQuery = computed(() =>
  path
    ? buildTableQuery(route.query, path, resolved.value.resolvedSteps.slice(0, -1))
    : route.query,
);
</script>

<template>
  <DataTable :value="rows" scrollable>
    <template #header>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <router-link
          v-if="isNested"
          :to="{ query: parentQuery, hash }"
          class="text-primary-600 hover:text-primary-700 mb-2 inline-flex items-center gap-1.5 text-sm font-medium transition-colors"
        >
          <ChevronLeftIcon class="size-4 shrink-0" aria-hidden="true" />
          <span>{{ t("presentation.table.backToParentTable") }}</span>
        </router-link>
      </div>
    </template>
    <!-- Always render ColumnGroup — v-if on ColumnGroup itself causes PrimeVue to duplicate body cells -->
    <ColumnGroup type="header">
      <Row>
        <Column
          v-for="groupCol of groupHeaders"
          :key="groupCol.idShort"
          :colspan="groupCol.colspan"
          :rowspan="groupCol.isGroup ? 1 : hasGroups ? 2 : 1"
        >
          <template #header>
            <TableColumnHeader :header="groupCol.header" :description="groupCol.description" />
          </template>
        </Column>
      </Row>
      <Row v-if="hasGroups">
        <template v-for="groupCol of groupHeaders" :key="groupCol.idShort">
          <Column
            v-for="subCol of columns.filter((c) => c.groupIdShort === groupCol.idShort)"
            :key="subCol.field"
          >
            <template #header>
              <TableColumnHeader :header="subCol.header" :description="subCol.description" />
            </template>
          </Column>
        </template>
      </Row>
    </ColumnGroup>
    <Column v-for="col of columns" :key="col.field" :field="col.field" :style="col.style">
      <template #header>
        <TableColumnHeader :header="col.header" :description="col.description" />
      </template>
      <template #body="slotProps">
        <NestedTableCell
          v-if="col.isTableColumn"
          :element="slotProps.data[col.field]"
          :query="drillInQuery(col.field, slotProps.index)"
          :hash="hash"
        />
        <SubmodelElementValue
          v-else
          :element="slotProps.data[col.field]"
          :path="cellPath(col.field)"
        />
      </template>
    </Column>
  </DataTable>
</template>
