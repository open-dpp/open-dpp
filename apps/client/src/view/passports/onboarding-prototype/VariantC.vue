<script lang="ts" setup>
// PROTOTYPE, throw away.
// Variant C: the list stays the hero. A "Getting started" checklist rail with a progress ring
// sits on the right, and pulsing "?" hotspots on the real controls open short help popovers.
import { computed, ref, watch } from "vue";
import {
  type Box,
  type OnboardingContext,
  type StepKey,
  STEPS,
  TARGET,
  useTargetRect,
} from "./onboarding-prototype";

const props = defineProps<{ ctx: OnboardingContext }>();

const collapsed = ref(false);
const expanded = ref<StepKey | null>(props.ctx.currentStep);
watch(
  () => props.ctx.currentStep,
  (step) => (expanded.value = step),
);

// progress ring
const R = 22;
const CIRC = 2 * Math.PI * R;
const dash = computed(() => `${(CIRC * props.ctx.doneCount) / 3} ${CIRC}`);

// help hotspots on the real page
const templatesLink = useTargetRect(() => TARGET.templatesLink);
const addButton = useTargetRect(() => TARGET.addPassport);
const qrButton = useTargetRect(() => (props.ctx.items.length ? TARGET.qr : null));

const openHotspot = ref<StepKey | null>(null);

const hotspots = computed(() => {
  const list: { key: StepKey; box: Box; title: string; text: string }[] = [];
  const push = (key: StepKey, box: Box | null, title: string, text: string) => {
    if (box && !props.ctx.progress[key]) list.push({ key, box, title, text });
  };
  push(
    "templates",
    templatesLink.value,
    "What are templates?",
    "A template defines which data a passport holds. Your org already has the official ones. Copy one to adapt it.",
  );
  push(
    "passports",
    addButton.value,
    "Add a passport",
    "Choose a template (or start blank). You can fill in the values afterwards, nothing is public until you publish.",
  );
  push(
    "presentation",
    qrButton.value,
    "Presentation view",
    "Shows the QR code and opens the public page of this passport. Publish the passport first.",
  );
  return list;
});
</script>

<template>
  <div class="grid gap-6 py-6" :class="collapsed ? '' : 'xl:grid-cols-[minmax(0,1fr)_340px]'">
    <div class="min-w-0">
      <slot name="table" />
    </div>

    <aside v-if="!collapsed" class="xl:sticky xl:top-20 xl:self-start">
      <div class="rounded-2xl border border-rule bg-white shadow-sm">
        <div class="flex items-center gap-4 border-b border-rule p-5">
          <svg width="56" height="56" viewBox="0 0 56 56" class="-rotate-90">
            <circle cx="28" cy="28" :r="R" fill="none" stroke="#eaecf0" stroke-width="6" />
            <circle
              cx="28"
              cy="28"
              :r="R"
              fill="none"
              stroke="var(--primary-600)"
              stroke-width="6"
              stroke-linecap="round"
              :stroke-dasharray="dash"
              class="transition-all duration-500"
            />
          </svg>
          <div class="flex-1">
            <h2 class="font-semibold text-ink">Getting started</h2>
            <p class="text-sm text-ink-muted">{{ props.ctx.doneCount }} of 3 done</p>
          </div>
          <button class="text-ink-subtle hover:text-ink" title="Hide checklist" @click="collapsed = true">
            <i class="pi pi-minus" />
          </button>
        </div>

        <ol class="divide-y divide-rule">
          <li v-for="step in STEPS" :key="step.key" class="p-4">
            <button
              class="flex w-full items-center gap-3 text-left"
              @click="expanded = expanded === step.key ? null : step.key"
            >
              <span
                class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 text-xs"
                :class="
                  props.ctx.progress[step.key]
                    ? 'border-primary-600 bg-primary-600 text-white'
                    : props.ctx.currentStep === step.key
                      ? 'border-primary-600 text-primary-600'
                      : 'border-gray-300 text-ink-subtle'
                "
              >
                <i v-if="props.ctx.progress[step.key]" class="pi pi-check text-[10px]" />
                <template v-else>{{ step.n }}</template>
              </span>
              <span
                class="flex-1 text-sm font-medium"
                :class="props.ctx.progress[step.key] ? 'text-ink-subtle line-through' : 'text-ink'"
              >
                {{ step.title }}
              </span>
              <i class="pi text-xs text-ink-subtle" :class="expanded === step.key ? 'pi-chevron-up' : 'pi-chevron-down'" />
            </button>
            <div v-if="expanded === step.key" class="mt-3 pl-9">
              <p class="text-sm text-ink-muted">{{ step.body }}</p>
              <div class="mt-3 flex flex-wrap gap-2">
                <Button
                  v-if="step.key === 'templates'"
                  label="Open templates"
                  size="small"
                  @click="props.ctx.goToTemplates()"
                />
                <Button
                  v-if="step.key === 'passports'"
                  label="New passport"
                  size="small"
                  @click="props.ctx.newPassport()"
                />
                <Button
                  v-if="step.key === 'presentation'"
                  label="Open presentation view"
                  size="small"
                  :disabled="!props.ctx.items.length"
                  @click="props.ctx.openPresentation()"
                />
                <Button
                  label="Learn more"
                  size="small"
                  text
                  icon="pi pi-book"
                  @click="props.ctx.toast('would open the docs for this step')"
                />
              </div>
            </div>
          </li>
        </ol>

        <div class="rounded-b-2xl bg-surface-recessed p-4 text-sm">
          <p class="font-medium text-ink">Stuck?</p>
          <div class="mt-2 flex flex-col gap-1.5">
            <button class="flex items-center gap-2 text-left text-ink-muted hover:text-ink" @click="props.ctx.toast('would play a 2-minute video')">
              <i class="pi pi-play-circle" /> Watch the 2-minute intro
            </button>
            <button class="flex items-center gap-2 text-left text-ink-muted hover:text-ink" @click="props.ctx.toast('would open the docs')">
              <i class="pi pi-book" /> Read the documentation
            </button>
            <button class="flex items-center gap-2 text-left text-ink-muted hover:text-ink" @click="props.ctx.toast('would open a chat or booking link')">
              <i class="pi pi-comments" /> Talk to us
            </button>
          </div>
        </div>
      </div>
    </aside>
  </div>

  <!-- collapsed checklist pill -->
  <button
    v-if="collapsed"
    class="fixed right-6 bottom-24 z-40 flex items-center gap-2 rounded-full bg-ink px-4 py-2 text-sm text-white shadow-lg"
    @click="collapsed = false"
  >
    <i class="pi pi-list-check" /> Getting started · {{ props.ctx.doneCount }}/3
  </button>

  <!-- help hotspots -->
  <div class="pointer-events-none fixed inset-0 z-[60]">
    <div
      v-for="spot in hotspots"
      :key="spot.key"
      class="absolute"
      :style="{ left: `${spot.box.right - 6}px`, top: `${spot.box.top - 10}px` }"
    >
      <button
        class="pointer-events-auto relative flex h-5 w-5 items-center justify-center rounded-full bg-primary-600 text-[11px] font-bold text-white shadow"
        :aria-label="spot.title"
        @click="openHotspot = openHotspot === spot.key ? null : spot.key"
      >
        <span class="absolute inset-0 animate-ping rounded-full bg-primary-500 opacity-60" />
        <span class="relative">?</span>
      </button>
      <div
        v-if="openHotspot === spot.key"
        class="pointer-events-auto absolute top-7 w-72 rounded-xl border border-rule bg-white p-4 text-sm shadow-xl"
        :class="spot.box.left > 600 ? 'right-0' : 'left-0'"
      >
        <p class="font-semibold text-ink">{{ spot.title }}</p>
        <p class="mt-1 text-ink-muted">{{ spot.text }}</p>
        <div class="mt-3 flex justify-end">
          <Button label="Got it" size="small" text @click="openHotspot = null" />
        </div>
      </div>
    </div>
  </div>
</template>
