<script setup lang="ts">
// PROTOTYPE (wayfinder #1428). Shown only when it applies: someone is signed in in this browser,
// or a Challenge Session already runs in it (the availability answer would say so, because the
// Challenge cookie travels with the request).
import { useRouter } from "vue-router";
import { useStartPrototype } from "./start-prototype-state.ts";

const page = useStartPrototype();
const router = useRouter();
</script>

<template>
  <Message
    v-if="page.signedIn.value || page.running.value"
    severity="warn"
    data-prototype-part="warnings"
  >
    <div class="flex flex-col gap-1 text-sm">
      <p v-if="page.signedIn.value">{{ page.t("signedIn") }}</p>
      <p v-if="page.running.value">{{ page.runningLine.value }}</p>
      <Button
        v-if="page.running.value"
        class="self-start p-0!"
        link
        size="small"
        :label="page.t('backToRunning')"
        @click="router.push({ path: '/', query: { variant: 'A' } })"
      />
    </div>
  </Message>
</template>
