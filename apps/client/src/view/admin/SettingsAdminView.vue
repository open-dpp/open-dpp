<script lang="ts" setup>
import { onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { ExclamationTriangleIcon } from "@heroicons/vue/24/solid";
import apiClient from "../../lib/api-client.ts";
import { useErrorHandlingStore } from "../../stores/error.handling.ts";
import {
  type BooleanSettingsResponseDto,
  ChallengePrivacyNoticeUrlSchema,
  ChallengeRecordingControllerSchema,
  ChallengeReplayRetentionDaysSchema,
  type InstanceSettingsDto,
  type InstanceSettingsUpdateDto,
  type StringSettingsResponseDto,
} from "@open-dpp/dto";
import { z } from "zod";
import { authClient } from "../../auth-client.ts";
import { useNotificationStore } from "../../stores/notification.ts";
import InstanceSettingTextInput from "../../components/admin/InstanceSettingTextInput.vue";

const { t } = useI18n();
const errorHandlingStore = useErrorHandlingStore();
const notificationStore = useNotificationStore();
type BooleanInstanceSetting = {
  key:
    | "signupEnabled"
    | "organizationCreationEnabled"
    | "organizationCreationRequiresVerifiedEmail"
    | "challengeModeEnabled";
  setting: BooleanSettingsResponseDto;
};

type ChallengeModeFieldKey =
  | "challengeRecordingController"
  | "challengePrivacyNoticeUrl"
  | "challengeReplayRetentionDays";
type ChallengeModeFields = Pick<InstanceSettingsDto, ChallengeModeFieldKey>;
type ChallengeModeFieldChange = Pick<InstanceSettingsUpdateDto, ChallengeModeFieldKey>;

/** Whole days only: "1.5" or "1e2" are refused, not rounded. */
const RetentionDaysInputSchema = z
  .string()
  .regex(/^\d+$/)
  .transform(Number)
  .pipe(ChallengeReplayRetentionDaysSchema);

const instanceSettings = ref<BooleanInstanceSetting[]>([
  {
    key: "signupEnabled",
    setting: { value: true },
  },
  {
    key: "organizationCreationEnabled",
    setting: { value: true },
  },
  {
    key: "organizationCreationRequiresVerifiedEmail",
    setting: { value: false },
  },
]);

const challengeModeSwitch = ref<BooleanInstanceSetting>({
  key: "challengeModeEnabled",
  setting: { value: false },
});
const challengeModeFields = ref<ChallengeModeFields>({
  challengeRecordingController: { value: null },
  challengePrivacyNoticeUrl: { value: null },
  challengeReplayRetentionDays: { value: 90 },
});

const permalinkBaseUrl = ref<StringSettingsResponseDto>({ value: null });
const effectiveFallback = ref<string>("");

const isSaving = ref(false);
const loading = ref(true);

async function fetchSettings() {
  try {
    loading.value = true;
    const res = await apiClient.dpp.instanceSettings.get();
    for (const setting of instanceSettings.value) {
      setting.setting = res.data[setting.key];
    }
    challengeModeSwitch.value.setting = res.data.challengeModeEnabled;
    challengeModeFields.value = {
      challengeRecordingController: res.data.challengeRecordingController,
      challengePrivacyNoticeUrl: res.data.challengePrivacyNoticeUrl,
      challengeReplayRetentionDays: res.data.challengeReplayRetentionDays,
    };
    permalinkBaseUrl.value = res.data.permalinkBaseUrl;
    effectiveFallback.value = res.data.effectiveFallback;
  } catch (error) {
    errorHandlingStore.logErrorWithNotification(
      t("organizations.admin.instanceSettings.error"),
      error,
    );
  } finally {
    loading.value = false;
  }
}

async function toggleInstanceSetting(setting: BooleanInstanceSetting) {
  if (setting.setting.locked || isSaving.value) {
    return;
  }
  isSaving.value = true;
  try {
    const res = await apiClient.dpp.instanceSettings.update({
      [setting.key]: setting.setting.value,
    });
    setting.setting = res.data[setting.key];
    notificationStore.addSuccessNotification(t("organizations.admin.instanceSettings.saved"));
  } catch (error) {
    setting.setting.value = !setting.setting.value;
    errorHandlingStore.logErrorWithNotification(
      t("organizations.admin.instanceSettings.error"),
      error,
    );
  } finally {
    isSaving.value = false;
  }
}

/** Stores one Challenge Mode field; on failure the field shows the stored value again. */
async function commitChallengeModeField(
  key: ChallengeModeFieldKey,
  change: ChallengeModeFieldChange,
) {
  if (challengeModeFields.value[key].locked || isSaving.value) return;
  isSaving.value = true;
  try {
    const res = await apiClient.dpp.instanceSettings.update(change);
    challengeModeFields.value = { ...challengeModeFields.value, [key]: res.data[key] };
    notificationStore.addSuccessNotification(t("organizations.admin.instanceSettings.saved"));
  } catch (error) {
    challengeModeFields.value = {
      ...challengeModeFields.value,
      [key]: { ...challengeModeFields.value[key] },
    };
    errorHandlingStore.logErrorWithNotification(
      t("organizations.admin.instanceSettings.error"),
      error,
    );
  } finally {
    isSaving.value = false;
  }
}

async function commitPermalinkBaseUrl(value: string | null) {
  if (permalinkBaseUrl.value.locked || isSaving.value) return;
  const previous = permalinkBaseUrl.value;
  isSaving.value = true;
  try {
    const res = await apiClient.dpp.instanceSettings.update({ permalinkBaseUrl: value });
    permalinkBaseUrl.value = res.data.permalinkBaseUrl;
    effectiveFallback.value = res.data.effectiveFallback;
    notificationStore.addSuccessNotification(t("organizations.admin.instanceSettings.saved"));
  } catch (error) {
    permalinkBaseUrl.value = previous;
    errorHandlingStore.logErrorWithNotification(
      t("organizations.admin.instanceSettings.error"),
      error,
    );
  } finally {
    isSaving.value = false;
  }
}

onMounted(async () => {
  await fetchSettings();
});
</script>

<template>
  <section>
    <div class="flex flex-col gap-3 p-3">
      <h2 class="text-lg font-semibold">
        {{ t("organizations.admin.instanceSettings.title") }}
      </h2>
      <InstanceSettingToogle
        v-for="setting in instanceSettings"
        v-model:model-value="setting.setting.value"
        @update:model-value="toggleInstanceSetting(setting)"
        :key="setting.key"
        :loading="loading"
        :isSaving="isSaving"
        :isLocked="!!setting.setting.locked"
        :translationKey="setting.key"
      />
      <section class="mt-3 flex flex-col gap-3">
        <div class="flex flex-col">
          <h3 class="font-semibold">
            {{ t("organizations.admin.instanceSettings.challengeMode.title") }}
          </h3>
          <p class="text-sm text-gray-500">
            {{ t("organizations.admin.instanceSettings.challengeMode.description") }}
          </p>
        </div>
        <InstanceSettingToogle
          v-model:model-value="challengeModeSwitch.setting.value"
          @update:model-value="toggleInstanceSetting(challengeModeSwitch)"
          :key="challengeModeSwitch.key"
          :loading="loading"
          :isSaving="isSaving"
          :isLocked="!!challengeModeSwitch.setting.locked"
          :translationKey="challengeModeSwitch.key"
        />
        <InstanceSettingTextInput
          :setting="challengeModeFields.challengeRecordingController"
          :loading="loading"
          :is-saving="isSaving"
          translation-key="challengeRecordingController"
          :schema="ChallengeRecordingControllerSchema"
          clearable
          @commit="
            (value) =>
              commitChallengeModeField('challengeRecordingController', {
                challengeRecordingController: value,
              })
          "
        />
        <InstanceSettingTextInput
          :setting="challengeModeFields.challengePrivacyNoticeUrl"
          :loading="loading"
          :is-saving="isSaving"
          translation-key="challengePrivacyNoticeUrl"
          :schema="ChallengePrivacyNoticeUrlSchema"
          clearable
          inputmode="url"
          @commit="
            (value) =>
              commitChallengeModeField('challengePrivacyNoticeUrl', {
                challengePrivacyNoticeUrl: value,
              })
          "
        />
        <InstanceSettingTextInput
          :setting="challengeModeFields.challengeReplayRetentionDays"
          :loading="loading"
          :is-saving="isSaving"
          translation-key="challengeReplayRetentionDays"
          :schema="RetentionDaysInputSchema"
          inputmode="numeric"
          @commit="
            (value) =>
              value !== null &&
              commitChallengeModeField('challengeReplayRetentionDays', {
                challengeReplayRetentionDays: value,
              })
          "
        />
      </section>
      <div
        data-testid="permalink-danger-zone"
        class="flex flex-col gap-3 rounded-lg border border-red-300 bg-red-50 p-4"
      >
        <div class="flex items-start gap-2 text-sm text-red-800">
          <span class="shrink-0 font-semibold tracking-wide text-red-700 uppercase">
            {{ t("organizations.admin.instanceSettings.permalinkBaseUrl.dangerZone") }}
          </span>
        </div>
        <div
          data-testid="permalink-danger-warning"
          class="flex items-start gap-2 rounded-md border border-red-200 bg-white p-3 text-sm text-red-700"
        >
          <ExclamationTriangleIcon class="mt-0.5 size-4 shrink-0 text-red-500" />
          <span>{{ t("organizations.admin.instanceSettings.permalinkBaseUrl.warning") }}</span>
        </div>
        <InstanceSettingUrlInput
          :model-value="permalinkBaseUrl.value"
          :loading="loading"
          :isSaving="isSaving"
          :isLocked="!!permalinkBaseUrl.locked"
          translationKey="permalinkBaseUrl"
          :effective-fallback="effectiveFallback"
          @commit="commitPermalinkBaseUrl"
        />
      </div>
    </div>
  </section>
</template>
