<script lang="ts" setup>
import Button from "primevue/button";
import { useI18n } from "vue-i18n";
import DeleteAccountCard from "../../components/profile/DeleteAccountCard.vue";
import ProfileForm from "../../components/profile/ProfileForm.vue";
import { useGuestProfile } from "../../composables/guest-profile.ts";

const { t } = useI18n();
const { backTarget, goBack, signOut } = useGuestProfile();
</script>

<template>
  <div class="bg-surface-recessed/50 min-h-screen">
    <header class="border-rule border-b bg-white px-4 py-3 sm:px-8">
      <div class="mx-auto flex max-w-5xl items-center justify-between gap-2">
        <Button
          v-if="backTarget"
          icon="icon-[mingcute--arrow-left-line]"
          :label="t('user.backToPassport')"
          text
          data-testid="guest-profile-back"
          @click="goBack"
        />
        <span v-else />
        <Button
          icon="icon-[mingcute--exit-line]"
          :label="t('user.logout')"
          text
          data-testid="guest-profile-sign-out"
          @click="signOut"
        />
      </div>
    </header>
    <main class="mx-auto max-w-5xl px-4 py-6 sm:px-8" data-testid="guest-profile">
      <h1 class="text-ink mb-4 text-lg font-semibold">{{ t("user.profile") }}</h1>
      <ProfileForm />
      <div class="border-rule mt-6 w-full max-w-160 border-t pt-6">
        <DeleteAccountCard />
      </div>
    </main>
  </div>
</template>
