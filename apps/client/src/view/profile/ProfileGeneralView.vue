<script lang="ts" setup>
import DeleteAccountCard from "../../components/profile/DeleteAccountCard.vue";
import ProfileForm from "../../components/profile/ProfileForm.vue";
</script>

<template>
  <div class="flex flex-col">
    <ProfileForm />
    <div class="border-rule mt-6 w-full max-w-160 border-t pt-6">
      <DeleteAccountCard />
    </div>
  </div>
</template>
