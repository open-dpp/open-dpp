<script setup lang="ts">
// PROTOTYPE (wayfinder #1420). Mount point of variant D inside the back office's top bar.
import { usePrototypeChallenge } from "./prototype-challenge-state.ts";
import ChallengePanelTopbar from "./ChallengePanelTopbar.vue";

const { state } = usePrototypeChallenge();
</script>

<template>
  <ChallengePanelTopbar v-if="state.active && state.variant === 'D'" frame="back-office" />
</template>
