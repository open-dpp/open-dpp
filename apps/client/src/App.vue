<script lang="ts" setup>
import Toast from "primevue/toast";
import { computed, defineAsyncComponent, onMounted } from "vue";
import { useRoute } from "vue-router";
import ChallengeDock from "./components/challenge/dock/ChallengeDock.vue";
import { useUserDeletedNotice } from "./composables/user-deletion.ts";
import { hidesChallengeDock } from "./lib/challenge.ts";
import SafelistTailwindCss from "./SafelistTailwindCss.vue";
import { useNotificationStore } from "./stores/notification.ts";

const route = useRoute();
const notificationStore = useNotificationStore();
const { showOnce: showUserDeletedNoticeOnce } = useUserDeletedNotice();

// here, and not in a page: children mount first, so `<Toast />` is listening by now, whatever
// page has loaded
onMounted(() => {
  notificationStore.markToastReady();
  showUserDeletedNoticeOnce();
});

const LayoutDefault = defineAsyncComponent(() => import("./layout/Main.vue"));
const LayoutPresentation = defineAsyncComponent(() => import("./layout/Presentation.vue"));
const LayoutNone = defineAsyncComponent(() => import("./layout/None.vue"));

const layout = computed(() => {
  if (route.meta.layout === "presentation") return LayoutPresentation;
  else if (route.meta.layout === "none") return LayoutNone;
  return LayoutDefault;
});
</script>

<template>
  <SafelistTailwindCss key="safelist" />
  <component :is="layout" key="layout" />
  <!-- every frame, so every tab of a Participant's browser shows the Challenge Session -->
  <ChallengeDock v-if="!hidesChallengeDock(route.path)" key="challenge-dock" />
  <!-- below 440px the default 25rem no longer fits between the 20px margins -->
  <Toast :breakpoints="{ '440px': { width: 'calc(100% - 40px)' } }" />
  <ConfirmDialog class="w-11/12 md:w-1/2" />
</template>
