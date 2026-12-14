<script lang="ts" setup>
// PROTOTYPE, throw away.
// Variant A: the real page, unchanged, with an Excalidraw-style annotation layer on top:
// handwritten notes, curved arrows and loops around the real sidebar link, Add button and QR icon.
import { computed, ref } from "vue";
import {
  type Box,
  INK,
  type OnboardingContext,
  type Pt,
  roughCheck,
  roughEllipse,
  roughUnderline,
  SKETCH_BLUE,
  SKETCH_GREEN,
  SKETCH_ORANGE,
  type StepKey,
  STEPS,
  TARGET,
  useTargetRect,
} from "./onboarding-prototype";
import SketchArrow from "./SketchArrow.vue";
import SketchCircle from "./SketchCircle.vue";

const props = defineProps<{ ctx: OnboardingContext }>();

const visible = ref(true);

const templatesLink = useTargetRect(() => TARGET.templatesLink);
const addButton = useTargetRect(() => TARGET.addPassport);
const qrButton = useTargetRect(() => (props.ctx.items.length ? TARGET.qr : null));
const table = useTargetRect(() => TARGET.table);

interface Note {
  key: StepKey;
  at: Pt; // top-left of the note
  width: number;
  text: string;
  arrowFrom: Pt;
  arrowTo: Pt;
  bend: number;
  dashed: boolean;
  circle: Box | null;
  color: string;
}

const clampX = (x: number, w: number) => Math.max(300, Math.min(window.innerWidth - w - 16, x));

const notes = computed<Note[]>(() => {
  const out: Note[] = [];
  const tpl = templatesLink.value;
  if (tpl) {
    const at = { x: clampX(tpl.right + 110, 270), y: tpl.top + 150 };
    out.push({
      key: "templates",
      at,
      width: 270,
      text: "Start here! Your official templates are already waiting. Use one, or build your own.",
      arrowFrom: { x: at.x - 8, y: at.y + 16 },
      arrowTo: { x: tpl.right + 14, y: tpl.top + tpl.height / 2 + 4 },
      bend: -0.3,
      dashed: false,
      circle: tpl,
      color: SKETCH_BLUE,
    });
  }
  const add = addButton.value;
  if (add) {
    const at = { x: clampX(add.left - 330, 260), y: add.bottom + 110 };
    out.push({
      key: "passports",
      at,
      width: 260,
      text: "Then create your first passport from that template",
      arrowFrom: { x: at.x + 230, y: at.y - 6 },
      arrowTo: { x: add.left + add.width / 2, y: add.bottom + 14 },
      bend: 0.3,
      dashed: false,
      circle: add,
      color: SKETCH_ORANGE,
    });
  }
  const qr = qrButton.value;
  const tbl = table.value;
  if (qr) {
    const at = { x: clampX(qr.left - 420, 290), y: qr.bottom + 70 };
    out.push({
      key: "presentation",
      at,
      width: 290,
      text: "Finally: the QR icon opens the presentation view, the page your customers will see",
      arrowFrom: { x: at.x + 290, y: at.y + 10 },
      arrowTo: { x: qr.left + qr.width / 2, y: qr.bottom + 12 },
      bend: 0.35,
      dashed: false,
      circle: qr,
      color: SKETCH_GREEN,
    });
  } else if (tbl) {
    const at = { x: clampX(tbl.right - 470, 290), y: tbl.bottom + 90 };
    out.push({
      key: "presentation",
      at,
      width: 290,
      text: "Later, each passport gets a QR icon over here. It opens the presentation view your customers see.",
      arrowFrom: { x: at.x + 295, y: at.y + 14 },
      arrowTo: { x: tbl.right - 60, y: tbl.bottom - 60 },
      bend: 0.35,
      dashed: true,
      circle: null,
      color: SKETCH_GREEN,
    });
  }
  return out;
});

function stepNumber(key: StepKey) {
  return STEPS.find((s) => s.key === key)!.n;
}

</script>

<template>
  <slot name="table" />

  <!-- annotation layer -->
  <div v-if="visible" class="pointer-events-none fixed inset-0 z-[60]">
    <svg class="absolute inset-0 h-full w-full overflow-visible">
      <g v-for="(note, i) in notes" :key="note.key" :opacity="props.ctx.progress[note.key] ? 0.35 : 1">
        <SketchArrow
          :from="note.arrowFrom"
          :to="note.arrowTo"
          :seed="i * 13 + 5"
          :bend="note.bend"
          :dashed="note.dashed"
          :color="INK"
        />
        <SketchCircle v-if="note.circle" :box="note.circle" :seed="i * 7 + 2" :color="note.color" />
      </g>
    </svg>

    <div
      v-for="(note, i) in notes"
      :key="note.key"
      class="font-sketch absolute text-[23px] leading-[1.05] text-[#1e1e1e] transition-opacity"
      :class="props.ctx.progress[note.key] ? 'opacity-40' : ''"
      :style="{
        left: `${note.at.x}px`,
        top: `${note.at.y}px`,
        width: `${note.width}px`,
        transform: `rotate(${[-2, 1.5, -1][i]}deg)`,
      }"
    >
      <div class="flex items-start gap-2">
        <svg width="34" height="34" viewBox="0 0 34 34" class="shrink-0 overflow-visible">
          <path
            :d="roughEllipse(17, 17, 14, 13, i + 40)"
            fill="none"
            :stroke="note.color"
            stroke-width="2.2"
          />
          <text x="17" y="24" text-anchor="middle" class="font-sketch" font-size="22" :fill="note.color" font-weight="700">
            {{ stepNumber(note.key) }}
          </text>
        </svg>
        <span
          :class="[
            props.ctx.progress[note.key] ? 'line-through decoration-2' : '',
            props.ctx.currentStep === note.key ? 'bg-[#ffec99]/80 px-1' : '',
          ]"
        >
          {{ note.text }}
        </span>
        <svg
          v-if="props.ctx.progress[note.key]"
          width="30"
          height="30"
          viewBox="0 0 30 30"
          class="shrink-0 overflow-visible"
        >
          <path :d="roughCheck(2, 4, 26, i + 9)" fill="none" :stroke="SKETCH_GREEN" stroke-width="3.5" stroke-linecap="round" />
        </svg>
      </div>
    </div>

    <div
      v-if="props.ctx.doneCount === 3"
      class="font-sketch absolute text-4xl text-[#2f9e44]"
      :style="{ left: '50%', top: '38%', transform: 'translateX(-20%) rotate(-4deg)' }"
    >
      All three done, nice!
      <svg width="260" height="16" class="block overflow-visible">
        <path :d="roughUnderline(0, 8, 250, 4)" fill="none" stroke="#2f9e44" stroke-width="3" />
      </svg>
    </div>
  </div>

  <!-- help button: toggles the sketch layer -->
  <button
    class="font-sketch fixed right-6 bottom-24 z-[61] flex items-center gap-2 rounded-xl border-2 border-[#1e1e1e] bg-white px-3 py-1 text-xl shadow-[3px_3px_0_#1e1e1e] hover:-translate-y-0.5"
    @click="visible = !visible"
  >
    <span v-if="visible">hide notes ✕</span>
    <span v-else>? show me how</span>
  </button>
</template>
