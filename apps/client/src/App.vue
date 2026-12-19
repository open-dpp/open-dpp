<script lang="ts" setup>
import Toast from "primevue/toast";
import { computed, defineAsyncComponent, onMounted } from "vue";
import { useRoute } from "vue-router";
import { useUserDeletedNotice } from "./composables/user-deletion.ts";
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
// PROTOTYPE (wayfinder #1420): the Challenge panel variants, development builds only
const ChallengePanelPrototype = import.meta.env.DEV
  ? defineAsyncComponent(
      () => import("./components/challenge/prototype/ChallengePanelPrototype.vue"),
    )
  : undefined;

const layout = computed(() => {
  if (route.meta.layout === "presentation") return LayoutPresentation;
  else if (route.meta.layout === "none") return LayoutNone;
  return LayoutDefault;
});
</script>

<template>
  <SafelistTailwindCss key="safelist" />
  <component :is="layout" key="layout" />
  <!-- PROTOTYPE (wayfinder #1428): no dock on the start page, so a running session never sees the code typed there;
       (#1429) nor on the Replay view prototype, whose ?variant= means its own variants -->
  <ChallengePanelPrototype
    v-if="
      ChallengePanelPrototype &&
      !route.path.startsWith('/challenge/') &&
      !route.path.startsWith('/admin/replays')
    "
    key="challenge-panel-prototype"
  />
  <!-- below 440px the default 25rem no longer fits between the 20px margins -->
  <Toast :breakpoints="{ '440px': { width: 'calc(100% - 40px)' } }" />
  <ConfirmDialog class="w-11/12 md:w-1/2" />
</template>
