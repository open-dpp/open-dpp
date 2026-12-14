<script lang="ts" setup>
// PROTOTYPE, throw away.
// Five onboarding variants on the existing passport list, switchable via `?variant=`,
// with the onboarding progress simulated via `?sim=` (fresh, templates, passports, done, real).
// The real list (data fetching, filters, pagination, dialogs) stays in PassportListView and
// reaches the variants as the `table` slot; variants only change what is rendered around it.
import type { DigitalProductDocumentDto } from "@open-dpp/dto";
import { computed, onMounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import PrototypeSwitcher from "../../../components/prototype/PrototypeSwitcher.vue";
import { useAasUtils } from "../../../composables/aas-utils";
import { useTemplates } from "../../../composables/templates";
import { useIndexStore } from "../../../stores";
import { useNotificationStore } from "../../../stores/notification";
import {
  type ListItem,
  loadSketchFont,
  type OnboardingContext,
  type Progress,
  readSim,
  SIM_MODES,
  simHidesPassports,
  STEPS,
  type TemplateItem,
} from "./onboarding-prototype";
import VariantA from "./VariantA.vue";
import VariantB from "./VariantB.vue";
import VariantC from "./VariantC.vue";
import VariantD from "./VariantD.vue";
import VariantE from "./VariantE.vue";

const props = defineProps<{
  items: DigitalProductDocumentDto[];
  totalCount: number | null | undefined;
}>();
const emit = defineEmits<{
  (e: "newPassport"): void;
  (e: "showQr", item: DigitalProductDocumentDto): void;
}>();

const VARIANTS = [
  { key: "0", name: "Current page (baseline)" },
  { key: "A", name: "Sketch notes on the real page" },
  { key: "B", name: "Welcome hero, 3-step journey" },
  { key: "C", name: "Checklist rail + help hotspots" },
  { key: "D", name: "Welcome modal + spotlight tour" },
  { key: "E", name: "Template-first gallery list" },
];
const components = { A: VariantA, B: VariantB, C: VariantC, D: VariantD, E: VariantE } as const;

const route = useRoute();
const router = useRouter();
const indexStore = useIndexStore();
const notificationStore = useNotificationStore();
const { parseDisplayNameFromEnvironment } = useAasUtils();

const variant = computed(() => String(route.query.variant ?? "0"));
const variantComponent = computed(
  () => components[variant.value as keyof typeof components] ?? null,
);
const sim = computed(() => readSim(route.query.sim));

// Only tracked in memory: did the user open a presentation view in this session?
const presentationSeen = ref(false);

const { templates: templatePage, fetchTemplates } = useTemplates();
onMounted(async () => {
  loadSketchFont();
  try {
    await fetchTemplates({ limit: 8 }, undefined);
  } catch {
    // the variants fall back to demo templates
  }
});

const templates = computed<TemplateItem[]>(() => {
  const real = (templatePage.value?.result ?? []).map((tpl) => ({
    id: tpl.id,
    name: parseDisplayNameFromEnvironment(tpl.environment),
    demo: false,
  }));
  if (real.length) return real;
  return ["Battery passport", "Textile passport", "Generic product"].map((name, i) => ({
    id: `demo-template-${i}`,
    name,
    demo: true,
  }));
});

const DEMO_ITEMS: ListItem[] = [
  { id: "demo-1", name: "E-bike battery 500Wh", status: "Published", updatedAt: "2026-12-10", demo: true },
  { id: "demo-2", name: "Organic cotton t-shirt", status: "Draft", updatedAt: "2026-12-12", demo: true },
  { id: "demo-3", name: "Office chair Model K", status: "Draft", updatedAt: "2026-12-13", demo: true },
];

const items = computed<ListItem[]>(() => {
  if (simHidesPassports(route.query.sim)) return [];
  const real = props.items.map((item) => ({
    id: item.id,
    name: parseDisplayNameFromEnvironment(item.environment) || item.id,
    status: item.lastStatusChange.currentStatus,
    updatedAt: item.updatedAt,
    demo: false,
    raw: item,
  }));
  if (real.length || sim.value === "real") return real;
  return DEMO_ITEMS;
});

const progress = computed<Progress>(() => {
  switch (sim.value) {
    case "fresh":
      return { templates: false, passports: false, presentation: false };
    case "templates":
      return { templates: true, passports: false, presentation: false };
    case "passports":
      return { templates: true, passports: true, presentation: false };
    case "done":
      return { templates: true, passports: true, presentation: true };
    default: {
      const hasPassports = (props.totalCount ?? props.items.length) > 0;
      return {
        templates: hasPassports,
        passports: hasPassports,
        presentation: presentationSeen.value,
      };
    }
  }
});

const currentStep = computed(() => STEPS.find((s) => !progress.value[s.key])?.key ?? null);
const doneCount = computed(() => STEPS.filter((s) => progress.value[s.key]).length);

function toast(message: string) {
  notificationStore.addInfoNotification(`Prototype: ${message}`);
}

const ctx = computed<OnboardingContext>(() => ({
  sim: sim.value,
  progress: progress.value,
  currentStep: currentStep.value,
  doneCount: doneCount.value,
  items: items.value,
  templates: templates.value,
  newPassport: () => emit("newPassport"),
  openPresentation: (item?: ListItem) => {
    const target = item ?? items.value[0];
    if (!target) {
      toast("no passport yet, so there is no presentation view to open");
      return;
    }
    presentationSeen.value = true;
    if (target.raw) emit("showQr", target.raw);
    else toast(`would open the presentation view of “${target.name}” (demo item)`);
  },
  goToTemplates: () => router.push(`/organizations/${indexStore.selectedOrganization}/templates`),
  editItem: (item: ListItem) => {
    if (item.demo) toast(`would open the editor of “${item.name}” (demo item)`);
    else router.push(`${route.path}/${item.id}`);
  },
  toast,
}));

const stateLine = computed(() => {
  const p = progress.value;
  const mark = (b: boolean) => (b ? "✓" : "·");
  return `steps ${mark(p.templates)} templates ${mark(p.passports)} passports ${mark(p.presentation)} presentation · current: ${currentStep.value ?? "none"} · ${items.value.length} passports shown · ${templates.value.length} templates${templates.value[0]?.demo ? " (demo)" : ""}`;
});
</script>

<template>
  <component :is="variantComponent" v-if="variantComponent" :ctx="ctx">
    <template #table>
      <slot name="table" />
    </template>
  </component>
  <slot v-else name="table" />

  <PrototypeSwitcher
    :variants="VARIANTS"
    :states="SIM_MODES.map((m) => ({ key: m.key, name: m.label }))"
  >
    {{ stateLine }}
  </PrototypeSwitcher>
</template>

<style>
.font-sketch {
  font-family: "Caveat", "Segoe Print", "Bradley Hand", "Comic Sans MS", cursive;
}
.bg-sketch-grid {
  background-image: radial-gradient(#d0d5dd 1px, transparent 1px);
  background-size: 22px 22px;
}
</style>
