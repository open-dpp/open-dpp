import type { PermalinkPublicDto, UniqueProductIdentifierListItemDto } from "@open-dpp/dto";
import { UniqueProductIdentifierType } from "@open-dpp/dto";
import { type MaybeRefOrGetter, toValue } from "vue";
import { useI18n } from "vue-i18n";

/** `permalinks` are the loaded permalinks of the passport, newest first. */
export function usePermalinkDeleteRules(permalinks: MaybeRefOrGetter<PermalinkPublicDto[]>) {
  const { t } = useI18n();

  function isLastPermalink(permalink: PermalinkPublicDto): boolean {
    const all = toValue(permalinks);
    return all.length === 1 && all[0]!.id === permalink.id;
  }

  /** Deleting the official permalink makes the newest remaining one official. */
  function deleteMessage(permalink: PermalinkPublicDto, message: string): string {
    if (!permalink.isOfficial) return message;
    const successor = toValue(permalinks).find((other) => other.id !== permalink.id);
    if (!successor) return message;
    return `${message} ${t("permalink.list.deleteOfficialSuccessor", { url: successor.publicUrl })}`;
  }

  /** A GS1 identifier takes its Digital Link permalink with it. */
  function permalinkDeletedWith(upi: UniqueProductIdentifierListItemDto) {
    if (upi.type !== UniqueProductIdentifierType.GS1) return undefined;
    return toValue(permalinks).find((permalink) => permalink.id === upi.permalink?.id);
  }

  function isLastPermalinkOfUpi(upi: UniqueProductIdentifierListItemDto): boolean {
    const permalink = permalinkDeletedWith(upi);
    return permalink !== undefined && isLastPermalink(permalink);
  }

  function upiDeleteMessage(upi: UniqueProductIdentifierListItemDto, message: string): string {
    const permalink = permalinkDeletedWith(upi);
    return permalink ? deleteMessage(permalink, message) : message;
  }

  return { isLastPermalink, deleteMessage, isLastPermalinkOfUpi, upiDeleteMessage };
}
