<script lang="ts" setup>
// PROTOTYPE, throw away.
// Variant B: a full-page welcome replaces the empty list. Three illustrated steps joined by
// hand-drawn arrows; the list only appears once onboarding is done or the user skips it.
import { computed, ref } from "vue";
import Doodle from "./Doodle.vue";
import SketchArrow from "./SketchArrow.vue";
import {
  type OnboardingContext,
  roughUnderline,
  SKETCH_ORANGE,
  STEPS,
} from "./onboarding-prototype";

const props = defineProps<{ ctx: OnboardingContext }>();

const skipped = ref(false);
const showList = computed(() => skipped.value || props.ctx.doneCount === 3);

const kinds = { templates: "templates", passports: "passport", presentation: "presentation" } as const;

function state(key: (typeof STEPS)[number]["key"]) {
  if (props.ctx.progress[key]) return "done";
  return props.ctx.currentStep === key ? "current" : "later";
}
</script>

<template>
  <div v-if="!showList" class="bg-sketch-grid -mx-4 min-h-full px-6 py-10 sm:-mx-6 lg:-mx-8 lg:px-14">
    <div class="mx-auto max-w-6xl">
      <p class="font-sketch -rotate-2 text-3xl text-[#e8590c]">hey, welcome aboard!</p>
      <h1 class="mt-1 text-4xl font-bold tracking-tight text-ink">
        Your first digital product passport in
        <span class="relative inline-block">
          three steps
          <svg class="absolute -bottom-3 left-0 h-4 w-full overflow-visible" viewBox="0 0 200 16" preserveAspectRatio="none">
            <path :d="roughUnderline(0, 8, 200, 2)" fill="none" :stroke="SKETCH_ORANGE" stroke-width="3" />
          </svg>
        </span>
      </h1>
      <p class="mt-4 max-w-2xl text-lg text-ink-muted">
        This is where your organization's passports will live. Before the list fills up, here is
        the path most teams take.
      </p>

      <ol class="mt-14 grid grid-cols-1 items-start gap-y-10 lg:grid-cols-[1fr_90px_1fr_90px_1fr]">
        <template v-for="(step, i) in STEPS" :key="step.key">
          <li
            class="relative flex flex-col rounded-2xl border-2 bg-white p-6 transition"
            :class="{
              'border-[#1e1e1e] shadow-[5px_5px_0_#1e1e1e]': state(step.key) === 'current',
              'border-gray-200 opacity-70': state(step.key) === 'later',
              'border-green-600/50': state(step.key) === 'done',
            }"
          >
            <div
              v-if="state(step.key) === 'current'"
              class="font-sketch absolute -top-11 right-4 rotate-3 text-2xl text-[#e8590c]"
            >
              you are here ↓
            </div>
            <Doodle :kind="kinds[step.key]" :done="state(step.key) === 'done'" class="mx-auto h-32 w-40" />
            <div class="mt-4 flex items-center gap-2">
              <span
                class="font-sketch flex h-8 w-8 items-center justify-center rounded-full border-2 border-[#1e1e1e] text-xl font-bold"
              >
                {{ step.n }}
              </span>
              <h2 class="text-lg font-semibold text-ink">{{ step.title }}</h2>
            </div>
            <p class="mt-2 text-sm text-ink-muted">{{ step.body }}</p>

            <div class="mt-5 flex flex-wrap gap-2">
              <template v-if="step.key === 'templates'">
                <Button label="Browse templates" size="small" @click="props.ctx.goToTemplates()" />
                <Button label="Create my own" size="small" severity="secondary" @click="props.ctx.goToTemplates()" />
                <p class="w-full pt-1 text-xs text-ink-subtle">
                  {{ props.ctx.templates.length }} ready to use:
                  {{ props.ctx.templates.slice(0, 3).map((t) => t.name).join(", ") }}…
                </p>
              </template>
              <template v-else-if="step.key === 'passports'">
                <Button
                  label="Create passport"
                  size="small"
                  :severity="state(step.key) === 'later' ? 'secondary' : undefined"
                  @click="props.ctx.newPassport()"
                />
              </template>
              <template v-else>
                <Button
                  label="Open presentation view"
                  size="small"
                  :disabled="!props.ctx.items.length"
                  :severity="state(step.key) === 'later' ? 'secondary' : undefined"
                  @click="props.ctx.openPresentation()"
                />
                <p v-if="!props.ctx.items.length" class="w-full pt-1 text-xs text-ink-subtle">
                  Available once you have a passport.
                </p>
              </template>
            </div>
          </li>
          <li v-if="i < STEPS.length - 1" aria-hidden="true" class="hidden self-center lg:block">
            <svg viewBox="0 0 90 70" class="h-20 w-full overflow-visible">
              <SketchArrow :from="{ x: 6, y: 46 }" :to="{ x: 82, y: 30 }" :seed="i * 31 + 4" :bend="-0.35" />
            </svg>
          </li>
        </template>
      </ol>

      <div class="mt-12 flex items-center justify-between">
        <p class="font-sketch text-2xl text-ink-muted">
          psst, it takes about five minutes
        </p>
        <button class="text-sm text-ink-muted underline hover:text-ink" @click="skipped = true">
          Skip, show me the empty passport list
        </button>
      </div>
    </div>
  </div>

  <template v-else>
    <div
      v-if="props.ctx.doneCount < 3"
      class="my-4 flex items-center gap-4 rounded-xl border border-dashed border-gray-300 bg-surface-recessed px-4 py-2 text-sm"
    >
      <span class="font-sketch text-xl">getting started</span>
      <span v-for="step in STEPS" :key="step.key" class="flex items-center gap-1.5">
        <span
          class="h-2.5 w-2.5 rounded-full"
          :class="props.ctx.progress[step.key] ? 'bg-green-600' : 'bg-gray-300'"
        />
        {{ step.title }}
      </span>
      <button class="ml-auto text-primary-600 underline" @click="skipped = false">Show welcome</button>
    </div>
    <slot name="table" />
  </template>
</template>
