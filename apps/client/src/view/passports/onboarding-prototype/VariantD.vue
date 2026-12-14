<script lang="ts" setup>
// PROTOTYPE, throw away.
// Variant D: a welcome modal with an illustrated carousel, then an optional spotlight tour that
// dims the page and cuts out each real target in turn, with a card and a hand-drawn arrow.
import { computed, onMounted, ref } from "vue";
import Doodle from "./Doodle.vue";
import SketchArrow from "./SketchArrow.vue";
import { type OnboardingContext, STEPS, TARGET, useTargetRect } from "./onboarding-prototype";

const props = defineProps<{ ctx: OnboardingContext }>();

type Phase = "modal" | "tour" | "idle";
const phase = ref<Phase>("idle");
const slide = ref(0);
const tourStep = ref(0);

onMounted(() => {
  if (props.ctx.doneCount < 3) phase.value = "modal";
});

const slides = [
  {
    doodle: "welcome" as const,
    kicker: "Welcome",
    title: "Your organization is ready",
    body: "open-dpp turns product data into digital product passports. Here is how it fits together, in three short steps.",
  },
  ...STEPS.map((s) => ({
    doodle: ({ templates: "templates", passports: "passport", presentation: "presentation" } as const)[s.key],
    kicker: `Step ${s.n} of 3`,
    title: s.title,
    body: s.body,
  })),
];

function startTour() {
  phase.value = "tour";
  tourStep.value = 0;
}

// --- spotlight tour -------------------------------------------------------------------------
const tourTargets = computed(() => [
  {
    selector: TARGET.templatesLink,
    title: "1 · Templates",
    body: "The official templates are already here. Open one to see its structure, or copy it and make it your own.",
  },
  {
    selector: TARGET.addPassport,
    title: "2 · Create a passport",
    body: "Pick a template in the dialog. The passport starts as a draft, so you can fill it in at your own pace.",
  },
  props.ctx.items.length
    ? {
        selector: TARGET.qr,
        title: "3 · Presentation view",
        body: "The QR icon shows the code customers scan and opens the public page. Publish the passport first.",
      }
    : {
        selector: TARGET.table,
        title: "3 · Presentation view",
        body: "Your passports will be listed here. The QR icon on each row opens its presentation view: what customers see after scanning.",
      },
]);

const current = computed(() => tourTargets.value[tourStep.value]!);
const rect = useTargetRect(() => (phase.value === "tour" ? current.value.selector : null));

const PAD = 8;
const hole = computed(() => {
  const r = rect.value;
  if (!r) return null;
  // a very tall target (the table) is cut to its top part
  const height = Math.min(r.height, 260);
  return { x: r.left - PAD, y: r.top - PAD, w: r.width + PAD * 2, h: height + PAD * 2 };
});

const CARD_W = 320;
const card = computed(() => {
  const h = hole.value;
  if (!h) return { x: window.innerWidth / 2 - CARD_W / 2, y: 200, side: "none" as const };
  if (h.x < 300) return { x: h.x + h.w + 70, y: Math.max(80, h.y - 20), side: "right" as const };
  if (h.h > 200) return { x: h.x + h.w / 2 - CARD_W / 2, y: h.y + h.h + 40, side: "below" as const };
  return { x: Math.max(310, h.x + h.w - CARD_W - 40), y: h.y + h.h + 90, side: "below" as const };
});

const arrow = computed(() => {
  const h = hole.value;
  const c = card.value;
  if (!h || c.side === "none") return null;
  if (c.side === "right") {
    return { from: { x: c.x - 8, y: c.y + 30 }, to: { x: h.x + h.w + 10, y: h.y + h.h / 2 }, bend: -0.3 };
  }
  return { from: { x: c.x + CARD_W - 60, y: c.y - 8 }, to: { x: h.x + h.w / 2, y: h.y + h.h + 10 }, bend: 0.3 };
});

function next() {
  if (tourStep.value < tourTargets.value.length - 1) tourStep.value++;
  else phase.value = "idle";
}
</script>

<template>
  <slot name="table" />

  <!-- welcome modal with carousel -->
  <div v-if="phase === 'modal'" class="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-4">
    <div class="grid w-full max-w-3xl overflow-hidden rounded-2xl bg-white shadow-2xl md:grid-cols-2">
      <div class="bg-sketch-grid flex items-center justify-center bg-[#f8f9fa] p-10">
        <Transition mode="out-in" name="fade">
          <Doodle :key="slide" :kind="slides[slide]!.doodle" class="h-52 w-60" />
        </Transition>
      </div>
      <div class="flex flex-col p-8">
        <p class="font-sketch text-2xl text-[#e8590c]">{{ slides[slide]!.kicker }}</p>
        <h2 class="mt-1 text-2xl font-bold text-ink">{{ slides[slide]!.title }}</h2>
        <p class="mt-3 flex-1 text-ink-muted">{{ slides[slide]!.body }}</p>
        <div class="mt-6 flex items-center gap-1.5">
          <button
            v-for="(_, i) in slides"
            :key="i"
            class="h-2 rounded-full transition-all"
            :class="i === slide ? 'w-6 bg-ink' : 'w-2 bg-gray-300'"
            :aria-label="`Slide ${i + 1}`"
            @click="slide = i"
          />
        </div>
        <div class="mt-6 flex items-center justify-between gap-2">
          <Button label="Skip" text severity="secondary" @click="phase = 'idle'" />
          <div class="flex gap-2">
            <Button v-if="slide > 0" label="Back" severity="secondary" @click="slide--" />
            <Button v-if="slide < slides.length - 1" label="Next" @click="slide++" />
            <Button v-else label="Show me around" icon="pi pi-compass" @click="startTour" />
          </div>
        </div>
      </div>
    </div>
  </div>

  <!-- spotlight tour -->
  <div v-if="phase === 'tour'" class="fixed inset-0 z-[70]">
    <svg class="absolute inset-0 h-full w-full overflow-visible">
      <defs>
        <mask id="onboarding-spotlight">
          <rect x="0" y="0" width="100%" height="100%" fill="white" />
          <rect v-if="hole" :x="hole.x" :y="hole.y" :width="hole.w" :height="hole.h" rx="10" fill="black" />
        </mask>
      </defs>
      <rect x="0" y="0" width="100%" height="100%" fill="rgba(16,24,40,0.6)" mask="url(#onboarding-spotlight)" />
      <rect
        v-if="hole"
        :x="hole.x"
        :y="hole.y"
        :width="hole.w"
        :height="hole.h"
        rx="10"
        fill="none"
        stroke="#fff"
        stroke-width="2"
        stroke-dasharray="6 5"
      />
      <SketchArrow v-if="arrow" :from="arrow.from" :to="arrow.to" :bend="arrow.bend" :seed="tourStep * 17 + 3" color="#fff" />
    </svg>
    <div
      class="absolute rounded-xl bg-white p-5 shadow-2xl"
      :style="{ left: `${card.x}px`, top: `${card.y}px`, width: `${CARD_W}px` }"
    >
      <p class="text-xs font-medium tracking-wide text-ink-subtle uppercase">
        Tour · {{ tourStep + 1 }} / {{ tourTargets.length }}
      </p>
      <h3 class="mt-1 font-semibold text-ink">{{ current.title }}</h3>
      <p class="mt-2 text-sm text-ink-muted">{{ current.body }}</p>
      <div class="mt-4 flex items-center justify-between">
        <Button label="End tour" text size="small" severity="secondary" @click="phase = 'idle'" />
        <div class="flex gap-2">
          <Button v-if="tourStep > 0" label="Back" size="small" severity="secondary" @click="tourStep--" />
          <Button :label="tourStep === tourTargets.length - 1 ? 'Finish' : 'Next'" size="small" @click="next" />
        </div>
      </div>
    </div>
  </div>

  <!-- replay -->
  <button
    v-if="phase === 'idle'"
    class="fixed right-6 bottom-24 z-40 flex items-center gap-2 rounded-full border border-rule bg-white px-4 py-2 text-sm text-ink shadow-lg hover:bg-surface-recessed"
    @click="
      slide = 0;
      phase = 'modal';
    "
  >
    <i class="pi pi-compass" /> Replay welcome tour
  </button>
</template>
