// PROTOTYPE (wayfinder #1429, map #1413). Throwaway: the admin's UI language for the stub labels.
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { replayText, type ReplayLang, type ReplayTextKey } from "./replay-prototype-texts.ts";

export function useReplayLang() {
  const { locale } = useI18n();
  const lang = computed<ReplayLang>(() => (String(locale.value).startsWith("de") ? "de" : "en"));
  const rt = (key: ReplayTextKey, values: Record<string, string | number> = {}) =>
    replayText(lang.value, key, values);
  return { lang, rt };
}
