// PROTOTYPE, throw away. Five onboarding variants on the passport list, switchable via
// `?variant=A..E` and `?sim=fresh|templates|passports|done|real`. Dev builds only.
import type { DigitalProductDocumentDto } from "@open-dpp/dto";
import { onBeforeUnmount, onMounted, ref, type Ref } from "vue";

export type SimMode = "fresh" | "templates" | "passports" | "done" | "real";

export const SIM_MODES: { key: SimMode; label: string }[] = [
  { key: "fresh", label: "Fresh org · 0/3" },
  { key: "templates", label: "Template picked · 1/3" },
  { key: "passports", label: "Has passports · 2/3" },
  { key: "done", label: "All done · 3/3" },
  { key: "real", label: "Real data" },
];

export function readSim(value: unknown): SimMode {
  return SIM_MODES.some((m) => m.key === value) ? (value as SimMode) : "fresh";
}

/** In these simulated states the org has no passports yet, so the real list is shown empty. */
export function simHidesPassports(value: unknown): boolean {
  const sim = readSim(value);
  return sim === "fresh" || sim === "templates";
}

export interface Progress {
  templates: boolean;
  passports: boolean;
  presentation: boolean;
}
export type StepKey = keyof Progress;

export const STEPS: { key: StepKey; n: number; title: string; short: string; body: string }[] = [
  {
    key: "templates",
    n: 1,
    title: "Pick a template",
    short: "Templates",
    body: "Your organization already has the official templates. Use one as it is, or create your own structure.",
  },
  {
    key: "passports",
    n: 2,
    title: "Create a passport",
    short: "Passport",
    body: "A passport holds the data of one product. Start it from a template and fill in the values.",
  },
  {
    key: "presentation",
    n: 3,
    title: "View it like your customers",
    short: "Presentation",
    body: "The QR code on every passport opens its presentation view: the public page your customers see.",
  },
];

export interface ListItem {
  id: string;
  name: string;
  updatedAt: string | Date;
  status: string;
  demo: boolean;
  raw?: DigitalProductDocumentDto;
}

export interface TemplateItem {
  id: string;
  name: string;
  demo: boolean;
}

export interface OnboardingContext {
  sim: SimMode;
  progress: Progress;
  currentStep: StepKey | null;
  doneCount: number;
  items: ListItem[];
  templates: TemplateItem[];
  newPassport: () => void;
  openPresentation: (item?: ListItem) => void;
  goToTemplates: () => void;
  editItem: (item: ListItem) => void;
  toast: (message: string) => void;
}

// Elements of the real page the sketches point at
export const TARGET = {
  templatesLink: 'nav a[href$="/templates"]',
  addPassport: '[data-onboarding="add-passport"]',
  qr: '[data-onboarding="qr"]',
  table: '[data-onboarding="passport-table"]',
};

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
  top: number;
  left: number;
  right: number;
  bottom: number;
}

/** Viewport rect of the first visible element matching the selector, kept up to date. */
export function useTargetRect(selector: () => string | null): Ref<Box | null> {
  const rect = ref<Box | null>(null);
  let timer: number | undefined;

  function update() {
    const sel = selector();
    const el = sel
      ? Array.from(document.querySelectorAll(sel)).find((e) => {
          const r = e.getBoundingClientRect();
          return r.width > 0 && r.height > 0;
        })
      : undefined;
    if (!el) {
      if (rect.value) rect.value = null;
      return;
    }
    const r = el.getBoundingClientRect();
    const next: Box = {
      x: r.x,
      y: r.y,
      width: r.width,
      height: r.height,
      top: r.top,
      left: r.left,
      right: r.right,
      bottom: r.bottom,
    };
    const prev = rect.value;
    if (!prev || prev.x !== next.x || prev.y !== next.y || prev.width !== next.width) {
      rect.value = next;
    }
  }

  onMounted(() => {
    update();
    timer = window.setInterval(update, 150);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
  });
  onBeforeUnmount(() => {
    window.clearInterval(timer);
    window.removeEventListener("resize", update);
    window.removeEventListener("scroll", update, true);
  });
  return rect;
}

// ---------------------------------------------------------------------------------------------
// Hand-drawn ("Excalidraw style") path generators. Seeded, so a sketch does not flicker on redraw.
// ---------------------------------------------------------------------------------------------

export interface Pt {
  x: number;
  y: number;
}

function rng(seed: number) {
  let s = (Math.abs(Math.floor(seed * 9973)) % 2147483646) + 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function jit(r: () => number, amount: number) {
  return (r() - 0.5) * 2 * amount;
}

const f = (n: number) => n.toFixed(1);

export function roughLine(a: Pt, b: Pt, seed: number, wobble = 1.2): string {
  const r = rng(seed);
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const w = Math.min(wobble * (1 + len / 150), 3.5);
  const mx = (a.x + b.x) / 2 + jit(r, w);
  const my = (a.y + b.y) / 2 + jit(r, w);
  return `M ${f(a.x + jit(r, w * 0.5))} ${f(a.y + jit(r, w * 0.5))} Q ${f(mx)} ${f(my)} ${f(b.x + jit(r, w * 0.5))} ${f(b.y + jit(r, w * 0.5))}`;
}

export function roughRect(x: number, y: number, w: number, h: number, seed: number): string {
  const o = 2; // corners overshoot a little, like a quick pen stroke
  return [
    roughLine({ x: x - o, y }, { x: x + w + o, y }, seed),
    roughLine({ x: x + w, y: y - o }, { x: x + w, y: y + h + o }, seed + 1),
    roughLine({ x: x + w + o, y: y + h }, { x: x - o, y: y + h }, seed + 2),
    roughLine({ x, y: y + h + o }, { x, y: y - o }, seed + 3),
  ].join(" ");
}

function smooth(points: Pt[]): string {
  let d = `M ${f(points[0]!.x)} ${f(points[0]!.y)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] ?? points[i]!;
    const p1 = points[i]!;
    const p2 = points[i + 1]!;
    const p3 = points[i + 2] ?? p2;
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
    d += ` C ${f(c1.x)} ${f(c1.y)} ${f(c2.x)} ${f(c2.y)} ${f(p2.x)} ${f(p2.y)}`;
  }
  return d;
}

/** An ellipse that does not quite close, drawn the way a person circles something. */
export function roughEllipse(cx: number, cy: number, rx: number, ry: number, seed: number): string {
  const r = rng(seed);
  const n = 12;
  const start = r() * Math.PI * 2;
  const sweep = Math.PI * 2 + 0.45;
  const points: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const a = start + (i / n) * sweep;
    const k = 1 + jit(r, 0.07) + (i / n) * 0.06;
    points.push({ x: cx + Math.cos(a) * rx * k, y: cy + Math.sin(a) * ry * k });
  }
  return smooth(points);
}

/** A curved arrow: two slightly different strokes for the shaft, two for the head. */
export function roughArrow(
  from: Pt,
  to: Pt,
  seed: number,
  bend = 0.25,
): { shafts: string[]; head: string[] } {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.max(Math.hypot(dx, dy), 1);
  const c = { x: (from.x + to.x) / 2 + (-dy / len) * len * bend, y: (from.y + to.y) / 2 + (dx / len) * len * bend };
  const shafts = [0, 1].map((k) => {
    const r = rng(seed + k * 101);
    const w = 1.5 + len * 0.012;
    return `M ${f(from.x + jit(r, w))} ${f(from.y + jit(r, w))} Q ${f(c.x + jit(r, len * 0.03))} ${f(c.y + jit(r, len * 0.03))} ${f(to.x + jit(r, 1))} ${f(to.y + jit(r, 1))}`;
  });
  const angle = Math.atan2(to.y - c.y, to.x - c.x);
  const size = Math.min(18, 8 + len * 0.06);
  const head = [-1, 1].map((s, i) => {
    const a = angle + Math.PI + s * 0.48;
    return roughLine(to, { x: to.x + Math.cos(a) * size, y: to.y + Math.sin(a) * size }, seed + 7 + i, 0.6);
  });
  return { shafts, head };
}

export function roughCheck(x: number, y: number, size: number, seed: number): string {
  return [
    roughLine({ x, y: y + size * 0.55 }, { x: x + size * 0.38, y: y + size * 0.9 }, seed, 0.8),
    roughLine({ x: x + size * 0.36, y: y + size * 0.9 }, { x: x + size, y }, seed + 1, 0.8),
  ].join(" ");
}

export function roughUnderline(x: number, y: number, w: number, seed: number): string {
  const r = rng(seed);
  const points: Pt[] = [];
  for (let i = 0; i <= 6; i++) points.push({ x: x + (w * i) / 6, y: y + jit(r, 2.2) });
  return smooth(points);
}

// ---------------------------------------------------------------------------------------------

let fontLoaded = false;
/** Hand-written font for the sketches. Prototype only: a real build would self-host the font. */
export function loadSketchFont() {
  if (fontLoaded) return;
  fontLoaded = true;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = "https://fonts.googleapis.com/css2?family=Caveat:wght@500;700&display=swap";
  document.head.appendChild(link);
}

export const INK = "#1e1e1e";
export const SKETCH_BLUE = "#1971c2";
export const SKETCH_ORANGE = "#e8590c";
export const SKETCH_GREEN = "#2f9e44";
