<script lang="ts" setup>
import Toast from "primevue/toast";
import { computed, defineAsyncComponent, onMounted } from "vue";
import { useRoute } from "vue-router";
import { useUserDeletedNotice } from "./composables/user-deletion.ts";
import SafelistTailwindCss from "./SafelistTailwindCss.vue";

const route = useRoute();
const { showOnce: showUserDeletedNoticeOnce } = useUserDeletedNotice();

// here, and not in a page: the Toast below is mounted by now, whatever page has loaded
onMounted(showUserDeletedNoticeOnce);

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
  <Toast />
  <ConfirmDialog class="w-11/12 md:w-1/2" />
</template>
