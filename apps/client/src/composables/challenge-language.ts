import type { DisplayLanguageType } from "@open-dpp/dto";
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { getShortLocale } from "../stores/language.ts";
import { convertLanguageToLocale } from "../translations/util.ts";

/**
 * The language a Challenge page shows, as the Participant picks it on the page itself: the user
 * interface's language, which a start makes the Challenge Session's.
 */
export function useChallengeLanguage() {
  const { locale } = useI18n();
  return computed<DisplayLanguageType>({
    get: () => getShortLocale(locale.value),
    set: (next) => {
      locale.value = convertLanguageToLocale(next);
    },
  });
}
