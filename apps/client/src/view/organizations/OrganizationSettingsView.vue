<script lang="ts" setup>
import type { OrganizationDto } from "@open-dpp/api-client";
import type { BrandingDto } from "@open-dpp/dto";
import Button from "primevue/button";
import InputText from "primevue/inputtext";
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import MediaInput from "../../components/media/MediaInput.vue";
import CustomDomainSettings from "../../components/organizations/CustomDomainSettings.vue";
import { useBranding } from "../../composables/branding";
import apiClient from "../../lib/api-client";
import { useIndexStore } from "../../stores";
import { useErrorHandlingStore } from "../../stores/error.handling";
import { useNotificationStore } from "../../stores/notification";
import { useOrganizationsStore } from "../../stores/organizations";
import ContentViewWrapper from "../ContentViewWrapper.vue";
import { createColorPalette, isValidHexColor } from "../../lib/color";

const defaultColor = "6bad87";
// Bound from here, not written in the template: vue-tsc 3.3.12 to 3.3.14 turn a
// `//` inside a component attribute value into a comment in the code they
// generate, which breaks the type-check of that component's props. It can move
// back into the template with a release that has vuejs/language-tools#6371.
const permalinkBaseUrlPlaceholder = "https://passports.example.com";

const { t } = useI18n();
const organizationStore = useOrganizationsStore();
const indexStore = useIndexStore();
const errorHandlingStore = useErrorHandlingStore();
const notificationStore = useNotificationStore();

const organization = ref<OrganizationDto | null>(null);
const branding = ref<BrandingDto | null>(null);
const nameInvalid = ref(false);
/** The custom domain that is used for links instead of the base URL, or null. */
const activeCustomDomain = ref<string | null>(null);
const { applyBranding } = useBranding();

const colorInvalid = computed(() => {
  const value = branding.value?.primaryColor?.trim();
  return value != null && value.length > 0 && !isValidHexColor(value);
});

const colorPalette = computed(() => {
  const value = branding.value?.primaryColor;
  const hex = value && isValidHexColor(value) ? value : defaultColor;
  return createColorPalette(hex);
});

function trimToNull(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

async function save() {
  if (colorInvalid.value) {
    notificationStore.addErrorNotification(t("organizations.form.color.error"));
    return;
  }
  try {
    let updatedSettings = false;
    if (organization.value && indexStore.selectedOrganization) {
      const result = await apiClient.dpp.organizations.update(indexStore.selectedOrganization, {
        name: organization.value.name,
      });

      nameInvalid.value = false;
      organization.value = result.data;
      updatedSettings = true;

      await organizationStore.fetchOrganizations();
    }

    if (branding.value) {
      const brandingResult = await apiClient.dpp.branding.set({
        logo: branding.value.logo,
        primaryColor: trimToNull(branding.value.primaryColor),
        permalinkBaseUrl: trimToNull(branding.value.permalinkBaseUrl),
      });

      branding.value = brandingResult.data;
      updatedSettings = true;
    }

    if (updatedSettings) {
      await applyBranding();
      notificationStore.addSuccessNotification(t("organizations.form.updateSuccess"));
    }
  } catch (e) {
    nameInvalid.value = true;
    errorHandlingStore.logErrorWithNotification(t("organizations.form.updateError"), e);
  }
}

onMounted(async () => {
  organization.value = await organizationStore.fetchCurrentOrganization();
  branding.value = (await apiClient.dpp.branding.get()).data;
});
</script>

<template>
  <ContentViewWrapper>
    <h3 class="py-2 text-xl leading-6 font-semibold text-gray-900">
      {{ t("organizations.settings.title") }}
    </h3>
    <div class="mt-5 max-w-xl">
      <form v-if="organization" class="flex flex-col gap-4" @submit.prevent="save">
        <div class="flex flex-col gap-2">
          <label for="name" class="block text-sm leading-6 font-medium text-gray-900">{{
            t("organizations.form.name.label")
          }}</label>
          <InputText id="name" v-model="organization.name" :invalid="nameInvalid" />
          <small v-if="nameInvalid" class="text-red-500">{{
            t("organizations.form.name.error")
          }}</small>
        </div>
      </form>
      <form v-if="branding" class="mt-5 flex flex-col gap-2" @submit.prevent="save">
        <h3 class="py-2 text-lg leading-6 font-semibold text-gray-900">
          {{ t("organizations.settings.branding") }}
        </h3>

        <MediaInput
          v-model="branding.logo"
          context="organization"
          :label="t('organizations.form.image.label')"
        />
        <div class="flex flex-col gap-2">
          <label for="color" class="block text-sm leading-6 font-medium text-gray-900">{{
            t("organizations.form.color.label")
          }}</label>
          <small class="text-gray-700">{{ t("organizations.form.color.description") }}</small>
          <div class="flex items-center gap-2">
            <ColorPicker
              id="color"
              v-model="branding.primaryColor"
              :default-color="defaultColor"
              :invalid="colorInvalid"
            />
            <InputGroup>
              <InputGroupAddon>#</InputGroupAddon>
              <InputText
                id="color"
                v-model="branding.primaryColor"
                maxlength="6"
                inputmode="text"
                :placeholder="defaultColor"
                :invalid="colorInvalid"
              />
            </InputGroup>
            <Button
              severity="secondary"
              :disabled="branding.primaryColor === null"
              @click="branding.primaryColor = null"
            >
              {{ t("common.reset") }}
            </Button>
          </div>
          <small v-if="colorInvalid" class="text-red-500">{{
            t("organizations.form.color.error")
          }}</small>
        </div>
        <div class="flex flex-col gap-2">
          <label for="color" class="block text-sm leading-6 font-medium text-gray-900">{{
            t("organizations.form.color.palette")
          }}</label>
          <div class="flex items-center gap-2">
            <div
              v-for="(color, index) in colorPalette"
              class="h-6 w-6 rounded-md"
              :style="{ backgroundColor: color }"
            ></div>
          </div>
        </div>
        <div class="flex flex-col gap-2">
          <label for="permalinkBaseUrl" class="block text-sm leading-6 font-medium text-gray-900">{{
            t("organizations.form.permalinkBaseUrl.label")
          }}</label>
          <small class="text-gray-700">{{
            activeCustomDomain
              ? t("organizations.form.permalinkBaseUrl.replaced", { hostname: activeCustomDomain })
              : t("organizations.form.permalinkBaseUrl.description")
          }}</small>
          <InputText
            id="permalinkBaseUrl"
            v-model="branding.permalinkBaseUrl"
            :disabled="activeCustomDomain !== null"
            :placeholder="permalinkBaseUrlPlaceholder"
            inputmode="url"
            autocomplete="off"
            spellcheck="false"
          />
        </div>
      </form>

      <div class="mt-4">
        <Button type="submit" :label="t('common.save')" @click="save" />
      </div>
    </div>
    <CustomDomainSettings v-model:active-hostname="activeCustomDomain" />
  </ContentViewWrapper>
</template>
