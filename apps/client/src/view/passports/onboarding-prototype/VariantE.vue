<script lang="ts" setup>
// PROTOTYPE, throw away.
// Variant E: the list itself is redesigned so it teaches. Templates come first, as a strip to
// start from; passports are cards with a prominent "Preview" (presentation view); an empty org
// sees ghost cards with a sticky note instead of "No records found". The real table is one click away.
import dayjs from "dayjs";
import { ref } from "vue";
import Doodle from "./Doodle.vue";
import SketchArrow from "./SketchArrow.vue";
import type { OnboardingContext } from "./onboarding-prototype";

const props = defineProps<{ ctx: OnboardingContext }>();

const view = ref<"cards" | "table">("cards");

function statusClass(status: string) {
  const s = status.toLowerCase();
  if (s.includes("publish")) return "bg-green-50 text-green-700 ring-green-600/20";
  if (s.includes("archiv")) return "bg-gray-100 text-gray-600 ring-gray-500/20";
  return "bg-amber-50 text-amber-700 ring-amber-600/20";
}

function useTemplate(name: string) {
  props.ctx.toast(`would open “New passport” with “${name}” preselected`);
  props.ctx.newPassport();
}
</script>

<template>
  <div class="py-6">
    <!-- header -->
    <div class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 class="text-2xl font-bold text-ink">Passports</h1>
        <p class="text-sm text-ink-muted">
          {{ props.ctx.items.length ? `${props.ctx.items.length} passports` : "No passports yet" }} ·
          start from one of {{ props.ctx.templates.length }} templates
        </p>
      </div>
      <div class="flex items-center gap-2">
        <IconField>
          <InputIcon class="pi pi-search" />
          <InputText placeholder="Search passports" size="small" />
        </IconField>
        <div class="flex rounded-lg border border-rule p-0.5">
          <button
            v-for="v in ['cards', 'table'] as const"
            :key="v"
            class="rounded-md px-2.5 py-1 text-sm"
            :class="view === v ? 'bg-ink text-white' : 'text-ink-muted'"
            @click="view = v"
          >
            <i :class="v === 'cards' ? 'pi pi-th-large' : 'pi pi-list'" />
          </button>
        </div>
        <Button label="New passport" icon="pi pi-plus" @click="props.ctx.newPassport()" />
        <Button
          icon="pi pi-ellipsis-h"
          severity="secondary"
          aria-label="Import, bulk import, registry export"
          title="Import · Bulk import · Registry export"
          @click="props.ctx.toast('import, bulk import and registry export would live in this menu')"
        />
      </div>
    </div>

    <!-- template strip -->
    <section class="mt-6">
      <div class="flex items-baseline gap-3">
        <h2 class="text-sm font-semibold tracking-wide text-ink-muted uppercase">Start from a template</h2>
        <button class="text-sm text-primary-600 hover:underline" @click="props.ctx.goToTemplates()">
          All templates →
        </button>
      </div>
      <div class="mt-3 flex gap-3 overflow-x-auto pb-2">
        <button
          v-for="tpl in props.ctx.templates.slice(0, 5)"
          :key="tpl.id"
          class="group flex w-52 shrink-0 flex-col rounded-xl border border-rule bg-white p-4 text-left transition hover:border-primary-600 hover:shadow-md"
          @click="useTemplate(tpl.name)"
        >
          <Doodle kind="templates" class="h-14 w-16" />
          <span class="mt-3 line-clamp-2 text-sm font-medium text-ink">{{ tpl.name }}</span>
          <span class="mt-1 text-xs text-ink-subtle">Official template</span>
          <span class="mt-3 text-xs font-medium text-primary-600 opacity-0 group-hover:opacity-100">
            Use this template →
          </span>
        </button>
        <button
          class="flex w-52 shrink-0 flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-gray-300 p-4 text-center text-sm text-ink-muted hover:border-ink hover:text-ink"
          @click="props.ctx.goToTemplates()"
        >
          <i class="pi pi-pencil text-xl" />
          Create your own template
        </button>
      </div>
    </section>

    <!-- passports -->
    <section class="mt-8">
      <h2 class="text-sm font-semibold tracking-wide text-ink-muted uppercase">Your passports</h2>

      <div v-if="view === 'table'" class="mt-3">
        <slot name="table" />
      </div>

      <div v-else-if="props.ctx.items.length" class="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
        <article
          v-for="item in props.ctx.items"
          :key="item.id"
          class="flex flex-col overflow-hidden rounded-xl border border-rule bg-white"
        >
          <div class="bg-sketch-grid flex h-28 items-center justify-center bg-surface-recessed">
            <Doodle kind="passport" class="h-20 w-24" />
          </div>
          <div class="flex flex-1 flex-col p-4">
            <div class="flex items-start justify-between gap-2">
              <h3 class="line-clamp-2 font-medium text-ink">{{ item.name }}</h3>
              <span class="shrink-0 rounded-full px-2 py-0.5 text-xs ring-1 ring-inset" :class="statusClass(item.status)">
                {{ item.status }}
              </span>
            </div>
            <p class="mt-1 text-xs text-ink-subtle">Updated {{ dayjs(item.updatedAt).format("LL") }}</p>
            <div class="mt-4 flex gap-2">
              <Button label="Edit" icon="pi pi-pencil" size="small" severity="secondary" class="flex-1" @click="props.ctx.editItem(item)" />
              <Button
                label="Preview"
                icon="pi pi-eye"
                size="small"
                class="flex-1"
                :data-onboarding="props.ctx.items[0] === item ? 'qr' : undefined"
                @click="props.ctx.openPresentation(item)"
              />
            </div>
          </div>
        </article>
      </div>

      <!-- empty state: ghost cards + sticky note -->
      <div v-else class="relative mt-3">
        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <div
            v-for="n in 3"
            :key="n"
            class="flex h-56 flex-col rounded-xl border-2 border-dashed border-gray-200 p-4"
            :style="{ opacity: 1 - n * 0.22 }"
          >
            <div class="h-24 rounded-lg bg-gray-100" />
            <div class="mt-4 h-3 w-2/3 rounded bg-gray-100" />
            <div class="mt-2 h-3 w-1/3 rounded bg-gray-100" />
            <div class="mt-auto flex gap-2">
              <div class="h-7 flex-1 rounded bg-gray-100" />
              <div class="h-7 flex-1 rounded bg-gray-100" />
            </div>
          </div>
        </div>
        <div
          class="font-sketch absolute top-10 left-1/2 w-80 -translate-x-1/2 rotate-[-3deg] bg-[#fff3bf] p-5 text-[22px] leading-tight text-[#1e1e1e] shadow-[0_8px_20px_rgba(0,0,0,0.12)]"
        >
          Your passports will live here.
          <br />
          Pick a template above to make your first one, then hit
          <b>Preview</b> to see what your customers see.
          <svg class="pointer-events-none absolute -top-28 left-10 h-28 w-40 overflow-visible">
            <SketchArrow :from="{ x: 30, y: 105 }" :to="{ x: 10, y: 0 }" :bend="0.3" :seed="12" />
          </svg>
        </div>
      </div>
    </section>
  </div>
</template>
