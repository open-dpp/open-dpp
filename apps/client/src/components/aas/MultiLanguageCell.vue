<script setup lang="ts">
import type { LanguageTextDto, LanguageType } from "@open-dpp/dto";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { makeLanguageText } from "../../lib/submodel-element.ts";
import MultiLanguageCellDialog from "./MultiLanguageCellDialog.vue";

const texts = defineModel<LanguageTextDto[]>({ required: true });
const props = defineProps<{
  language: LanguageType;
  header: string;
  editable: boolean;
}>();

const { t } = useI18n();
const dialogVisible = ref(false);

const languageText = computed(() => makeLanguageText(texts.value));
const displayText = computed(() => languageText.value.toDisplayText(props.language));
const additionalCount = computed(() => languageText.value.additionalLanguageCount());

function save(newTexts: LanguageTextDto[]) {
  dialogVisible.value = false;
  texts.value = newTexts;
}
</script>

<template>
  <InputGroup v-if="props.editable" class="min-w-56">
    <!-- The button is the one keyboard stop; clicking the text opens the dialog as well. -->
    <InputText
      :model-value="displayText"
      :placeholder="t('aasEditor.table.noText')"
      :aria-label="props.header"
      class="cursor-pointer"
      readonly
      tabindex="-1"
      @click="dialogVisible = true"
    />
    <InputGroupAddon v-if="additionalCount > 0">+{{ additionalCount }}</InputGroupAddon>
    <InputGroupAddon>
      <Button
        icon="icon-[mingcute--pencil-line]"
        severity="secondary"
        variant="text"
        :aria-label="`${t('common.edit')} ${props.header}`"
        @click="dialogVisible = true"
      />
    </InputGroupAddon>
  </InputGroup>
  <div v-else class="flex items-center gap-2">
    <span class="max-w-60 truncate">{{ displayText || "–" }}</span>
    <Badge v-if="additionalCount > 0" severity="secondary" :value="`+${additionalCount}`" />
  </div>
  <MultiLanguageCellDialog
    v-if="dialogVisible"
    :header="props.header"
    :texts="texts"
    @save="save"
    @cancel="dialogVisible = false"
  />
</template>
