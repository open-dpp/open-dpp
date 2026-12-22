<script lang="ts" setup>
import { onMounted } from "vue";
import { useI18n } from "vue-i18n";
import RingLoader from "../../components/navigation/RingLoader.vue";
import CreateOrganizationForm from "../../components/organizations/CreateOrganizationForm.vue";
import { useOrganizationCreationAccess } from "../../composables/organization-creation-access.ts";
import { OrganizationCreationAccess } from "../../stores/instance-settings.ts";
import ContentViewWrapper from "../ContentViewWrapper.vue";

const BUSY_ICON = "pi pi-spinner pi-spin";

const { t } = useI18n();
const {
  access,
  loaded,
  checking,
  resending,
  notVerifiedYet,
  email,
  load,
  recheck,
  resendVerificationEmail,
} = useOrganizationCreationAccess();

onMounted(load);
</script>

<template>
  <ContentViewWrapper>
    <div class="flex flex-col gap-2">
      <Card>
        <template #content>
          <RingLoader v-if="!loaded" class="mx-auto w-fit" />
          <div
            v-else-if="access === OrganizationCreationAccess.ALLOWED"
            class="flex flex-col gap-2"
          >
            <h1 class="text-ink m-0 text-xl leading-snug font-semibold tracking-tight">
              {{ t("organizations.create") }}
            </h1>
            <CreateOrganizationForm />
          </div>
          <div
            v-else-if="access === OrganizationCreationAccess.NEEDS_VERIFIED_EMAIL"
            class="flex flex-col gap-4"
            data-testid="verify-email-first"
          >
            <div class="flex flex-col gap-2">
              <h1 class="text-ink m-0 text-xl leading-snug font-semibold tracking-tight">
                {{ t("organizations.verifyEmailFirst.title") }}
              </h1>
              <p class="text-ink-muted m-0 text-sm/6 text-pretty">
                {{ t("organizations.verifyEmailFirst.description") }}
              </p>
              <p v-if="email" class="text-ink-muted m-0 text-sm/6 text-pretty" data-replay-mask>
                {{ t("organizations.verifyEmailFirst.sentTo", { email }) }}
              </p>
            </div>
            <!-- The buttons stay enabled while busy: a disabled button drops the keyboard focus. -->
            <div class="flex flex-wrap gap-2">
              <Button
                :label="t('organizations.verifyEmailFirst.checkAgain')"
                :icon="checking ? BUSY_ICON : undefined"
                :aria-busy="checking"
                @click="recheck"
              />
              <Button
                :label="t('user.resendVerificationEmail.action')"
                :icon="resending ? BUSY_ICON : undefined"
                :aria-busy="resending"
                severity="secondary"
                @click="resendVerificationEmail"
              />
            </div>
            <!-- Always in the page, so that a screen reader announces the text when it appears. -->
            <p role="status" class="text-ink m-0 text-sm/6 text-pretty">
              <template v-if="notVerifiedYet">
                {{ t("organizations.verifyEmailFirst.notVerifiedYet") }}
              </template>
            </p>
          </div>
          <div v-else class="flex flex-col gap-2">
            <h1 class="text-ink m-0 text-xl leading-snug font-semibold tracking-tight">
              {{ t("organizations.organizationCreationDisabled.title") }}
            </h1>
            <p class="text-ink-muted m-0 text-sm/6 text-pretty">
              {{ t("organizations.organizationCreationDisabled.description") }}
            </p>
          </div>
        </template>
      </Card>
    </div>
  </ContentViewWrapper>
</template>
