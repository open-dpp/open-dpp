<script lang="ts" setup>
import { UserRoleDto } from "@open-dpp/dto";
import Button from "primevue/button";
import Dialog from "primevue/dialog";
import InputText from "primevue/inputtext";
import Message from "primevue/message";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import {
  type AccountDeletionOutcome,
  useAccountDeletion,
} from "../../composables/account-deletion.ts";
import { useUserStore } from "../../stores/user.ts";

const CONSEQUENCE_KEYS = [
  "user.deleteAccount.consequences.memberships",
  "user.deleteAccount.consequences.apiKeys",
  "user.deleteAccount.consequences.dataStays",
  "user.deleteAccount.consequences.irreversible",
] as const;

const FAILURE_KEYS: Record<Exclude<AccountDeletionOutcome, "deleted">, string> = {
  wrongPassword: "user.deleteAccount.wrongPassword",
  rateLimited: "user.deleteAccount.rateLimited",
  failed: "user.deleteAccount.failed",
};

const { t } = useI18n();
const userStore = useUserStore();
const { deleteAccount } = useAccountDeletion();

const visible = ref(false);
const password = ref("");
const error = ref<string | null>(null);
const deleting = ref(false);

const isInstanceAdmin = computed(() => userStore.user.role === UserRoleDto.ADMIN);

// Every time the dialog opens it starts without a password or an error
function open() {
  password.value = "";
  error.value = null;
  visible.value = true;
}

function close() {
  if (deleting.value) return;
  visible.value = false;
}

async function confirmDeletion() {
  // the button stays enabled while it works, so that the focus stays on it
  if (!password.value || deleting.value) return;
  deleting.value = true;
  error.value = null;
  try {
    const outcome = await deleteAccount(password.value);
    if (outcome === "deleted") {
      password.value = "";
      visible.value = false;
      return;
    }
    error.value = t(FAILURE_KEYS[outcome]);
  } finally {
    deleting.value = false;
  }
}
</script>

<template>
  <section class="flex flex-col gap-3" aria-labelledby="profile-danger-zone-heading">
    <h2
      id="profile-danger-zone-heading"
      class="text-ink m-0 text-xl leading-snug font-semibold tracking-tight"
    >
      {{ t("user.deleteAccount.title") }}
    </h2>
    <div
      class="border-rule bg-surface-recessed flex flex-wrap items-center justify-between gap-4 rounded-md border px-4 py-3"
    >
      <p class="text-ink-muted m-0 min-w-0 flex-1 basis-60 text-sm leading-normal">
        {{ t("user.deleteAccount.description") }}
      </p>
      <!-- opening the dialog is not the final action; the red button inside the dialog is -->
      <Button
        type="button"
        severity="secondary"
        size="small"
        icon="pi pi-trash"
        :label="t('user.deleteAccount.action')"
        data-testid="delete-account-open"
        @click="open"
      />
    </div>

    <Dialog
      v-model:visible="visible"
      modal
      :closable="!deleting"
      :close-on-escape="!deleting"
      :header="t('user.deleteAccount.dialogTitle')"
      class="w-full sm:w-[32rem]"
    >
      <form class="flex flex-col gap-4" @submit.prevent="confirmDeletion">
        <ul class="text-ink m-0 flex list-disc flex-col gap-1 pl-5 text-sm leading-normal">
          <li v-for="key in CONSEQUENCE_KEYS" :key="key">{{ t(key) }}</li>
        </ul>
        <p class="text-ink m-0 text-sm leading-normal">{{ t("user.deleteAccount.soleOwner") }}</p>
        <p
          v-if="isInstanceAdmin"
          class="text-ink m-0 text-sm leading-normal"
          data-testid="delete-account-admin-warning"
        >
          {{ t("user.deleteAccount.lastAdmin") }}
        </p>
        <div class="flex flex-col gap-2">
          <label class="text-ink text-sm leading-snug font-medium" for="delete-account-password">
            {{ t("user.deleteAccount.password") }}
          </label>
          <InputText
            id="delete-account-password"
            v-model="password"
            type="password"
            autocomplete="current-password"
            class="w-full"
            :invalid="!!error"
            :readonly="deleting"
            :aria-describedby="error ? 'delete-account-error' : undefined"
            data-testid="delete-account-password"
            autofocus
          />
          <Message
            v-if="error"
            id="delete-account-error"
            severity="error"
            variant="simple"
            size="small"
          >
            {{ error }}
          </Message>
        </div>
        <div class="flex justify-end gap-2">
          <Button
            type="button"
            severity="secondary"
            :label="t('common.cancel')"
            data-testid="delete-account-cancel"
            @click="close"
          />
          <Button
            type="submit"
            severity="danger"
            :icon="deleting ? 'pi pi-spinner pi-spin' : 'pi pi-trash'"
            :label="t('user.deleteAccount.confirm')"
            :aria-busy="deleting"
            :disabled="!password"
            data-testid="delete-account-submit"
          />
        </div>
      </form>
    </Dialog>
  </section>
</template>
