// PROTOTYPE (wayfinder #1429, map #1413). Throwaway: the admin navigation entries each variant
// proposes, added to SidebarContent.vue in development builds only. A and C: "Access codes" and
// "Replays" as two entries; B: one entry "Challenge Mode" for codes and Replays together.
import { FilmIcon, KeyIcon, PlayCircleIcon } from "@heroicons/vue/24/outline";
import type { FunctionalComponent } from "vue";
import { ref } from "vue";
import { replayText, type ReplayLang } from "./replay-prototype-texts.ts";

export const REPLAY_VARIANTS = ["A", "B", "C"] as const;
export type ReplayVariant = (typeof REPLAY_VARIANTS)[number];
export const REPLAY_VARIANT_NAMES: Record<ReplayVariant, string> = {
  A: "Replays list + Replay page",
  B: "One Challenge Mode page",
  C: "Split view",
};

// the variant last shown, so the sidebar keeps its entries on the other admin pages
export const replayVariant = ref<ReplayVariant | null>(null);

export function isReplayVariant(value: unknown): value is ReplayVariant {
  return REPLAY_VARIANTS.includes(value as ReplayVariant);
}

export interface PrototypeNavItem {
  name: string;
  to: string;
  icon: FunctionalComponent;
  show: () => boolean;
}

export function replayPrototypeNavItems(lang: ReplayLang): PrototypeNavItem[] {
  const variant = replayVariant.value;
  if (!variant) return [];
  const item = (key: Parameters<typeof replayText>[1], to: string, icon: FunctionalComponent) => ({
    name: replayText(lang, key),
    to,
    icon,
    show: () => true,
  });
  return variant === "B"
    ? [item("navChallengeMode", `/admin/replays?variant=B`, PlayCircleIcon)]
    : [
        item("navAccessCodes", `/admin/replays/codes?variant=${variant}`, KeyIcon),
        item("navReplays", `/admin/replays?variant=${variant}`, FilmIcon),
      ];
}
