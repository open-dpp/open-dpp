import type {
  PermalinkPublicDto,
  PresentationConfigurationDto,
  UniqueProductIdentifierListItemDto,
} from "@open-dpp/dto";
import { PermalinkKind, UniqueProductIdentifierType } from "@open-dpp/dto";
import { isAxiosError } from "axios";
import { computed, type MaybeRefOrGetter, ref, toValue, watch } from "vue";
import { useI18n } from "vue-i18n";
import apiClient from "../lib/api-client";
import { useErrorHandlingStore } from "../stores/error.handling";

interface PermalinkCreateDialogOptions {
  passportId: MaybeRefOrGetter<string>;
  upis: MaybeRefOrGetter<UniqueProductIdentifierListItemDto[]>;
  configs: MaybeRefOrGetter<PresentationConfigurationDto[]>;
  preselectedUpiId: MaybeRefOrGetter<string | undefined>;
  isDraft: MaybeRefOrGetter<boolean>;
  isFirstPermalink: MaybeRefOrGetter<boolean>;
  onCreated: (permalink: PermalinkPublicDto) => void;
}

function trimToNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

export function usePermalinkCreateDialog(options: PermalinkCreateDialogOptions) {
  const { t } = useI18n();
  const errorHandlingStore = useErrorHandlingStore();

  const selectedUpiId = ref<string | undefined>(toValue(options.preselectedUpiId));
  const slug = ref("");
  const baseUrl = ref("");
  const gs1DataAttributes = ref<Record<string, string>>({});
  const gs1AttributesValid = ref(true);
  const officialTicked = ref(true);

  const conflictError = ref<string | null>(null);
  const busy = ref(false);

  const selectedUpi = computed(() =>
    toValue(options.upis).find((upi) => upi.uuid === selectedUpiId.value),
  );
  const isGs1 = computed(() => selectedUpi.value?.type === UniqueProductIdentifierType.GS1);

  const kindLabel = computed(() =>
    isGs1.value ? t("permalink.list.kindGs1Link") : t("permalink.list.kindPresentation"),
  );

  const isOfficialChoiceOffered = computed(() => toValue(options.isDraft));
  const isOfficialChoiceLocked = computed(() => toValue(options.isFirstPermalink));
  const makeOfficial = computed({
    get: () => isOfficialChoiceLocked.value || officialTicked.value,
    set: (value: boolean) => {
      officialTicked.value = value;
    },
  });

  const canSubmit = computed(() => !busy.value && (!isGs1.value || gs1AttributesValid.value));

  function upiLabel(upi: UniqueProductIdentifierListItemDto): string {
    if (upi.type === UniqueProductIdentifierType.GS1) {
      const parts: string[] = [];
      if (upi.gtin) parts.push(upi.gtin);
      if (upi.batch) parts.push(upi.batch);
      if (upi.serial) parts.push(upi.serial);
      return parts.length > 0 ? parts.join(" / ") : upi.uuid;
    }
    return upi.uuid;
  }

  watch(
    () => toValue(options.preselectedUpiId),
    (upiId) => {
      if (upiId) selectedUpiId.value = upiId;
    },
  );

  function createRequest() {
    const common = {
      passportId: toValue(options.passportId),
      baseUrl: trimToNull(baseUrl.value),
      ...(isOfficialChoiceOffered.value ? { makeOfficial: makeOfficial.value } : {}),
    };
    if (isGs1.value) {
      return {
        ...common,
        kind: PermalinkKind.GS1_LINK,
        uniqueProductIdentifierId: selectedUpiId.value as string,
        presentationConfigurationId: null,
        gs1DataAttributes:
          Object.keys(gs1DataAttributes.value).length > 0 ? gs1DataAttributes.value : null,
      };
    }
    return {
      ...common,
      kind: PermalinkKind.OPEN_DPP,
      uniqueProductIdentifierId: selectedUpiId.value ?? null,
      // ponytail: config select hidden (#684) — auto-target last created config
      presentationConfigurationId: toValue(options.configs).at(-1)?.id ?? null,
      slug: trimToNull(slug.value),
    };
  }

  function resetForm() {
    selectedUpiId.value = undefined;
    slug.value = "";
    baseUrl.value = "";
    gs1DataAttributes.value = {};
    officialTicked.value = true;
    conflictError.value = null;
  }

  async function submit() {
    if (!canSubmit.value) return;
    conflictError.value = null;
    busy.value = true;
    try {
      const response = await apiClient.dpp.permalinks.create(createRequest());
      options.onCreated(response.data as PermalinkPublicDto);
      resetForm();
    } catch (e: unknown) {
      const status = isAxiosError(e) ? e.response?.status : undefined;
      if (status === 409) {
        conflictError.value = isGs1.value
          ? t("permalink.create.upiConflict")
          : t("permalink.create.slugConflict");
      } else {
        errorHandlingStore.logErrorWithNotification(t("permalink.create.createFailed"), e);
      }
    } finally {
      busy.value = false;
    }
  }

  return {
    selectedUpiId,
    slug,
    baseUrl,
    gs1DataAttributes,
    gs1AttributesValid,
    conflictError,
    busy,
    isGs1,
    kindLabel,
    isOfficialChoiceOffered,
    isOfficialChoiceLocked,
    makeOfficial,
    canSubmit,
    upiLabel,
    submit,
  };
}
