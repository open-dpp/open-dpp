<script setup lang="ts">
import dayjs from "dayjs";
import utc from "dayjs/plugin/utc";
import { useI18n } from "vue-i18n";
import isSameOrBefore from "dayjs/plugin/isSameOrBefore";
import { useInvitations } from "../../composables/invitation";
import { InvitationStatusDto } from "@open-dpp/dto";
import { onMounted } from "vue";

dayjs.extend(utc);
dayjs.extend(isSameOrBefore);

const { t } = useI18n();

function isInvitationDisabled(expiresAt: string) {
  return dayjs(expiresAt).isSameOrBefore(dayjs());
}

const { invitations, fetchInvitations } = useInvitations();

async function fetchPendingInvitations() {
  await fetchInvitations({ status: InvitationStatusDto.PENDING });
}

onMounted(async () => {
  await fetchPendingInvitations();
});
</script>

<template>
  <Card>
    <template #content>
      <DataTable :value="invitations" tableStyle="min-width: 50rem">
        <template #header>
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="text-xl font-bold">{{ t("organizations.userInvitations.title") }}</span>
            <Button
              icon="icon-[mingcute--refresh-2-line]"
              rounded
              raised
              @click="fetchPendingInvitations()"
            />
          </div>
        </template>
        <Column field="id" header="Id"></Column>
        <Column
          field="organization.name"
          :header="t('organizations.invitation.invitedToOrganization')"
        />
        <Column field="inviter.name" :header="t('organizations.invitation.invitedBy')" />
        <Column :header="t('organizations.invitation.expiresAt')">
          <template #body="slotProps">
            <p>
              {{ dayjs(slotProps.data.expiresAt).format("LLL") }}
            </p>
          </template>
        </Column>
        <Column>
          <template #body="{ data }">
            <div class="flex w-full justify-end">
              <div class="flex items-center gap-2 rounded-md">
                <Button v-if="!isInvitationDisabled(data.expiresAt)" asChild v-slot="slotProps">
                  <RouterLink :to="`/accept-invitation/${data.id}`" :class="slotProps.class">{{
                    t("organizations.invitation.accept")
                  }}</RouterLink>
                </Button>
                <p v-else class="text-red-400">
                  {{ t("organizations.invitation.expired") }}
                </p>
              </div>
            </div>
          </template>
        </Column>
      </DataTable>
    </template>
  </Card>
</template>
