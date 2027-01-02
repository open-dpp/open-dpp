import { DigitalProductDocumentStatusDto, Populates, type TemplateDto } from "@open-dpp/dto";
import { useI18n } from "vue-i18n";
import apiClient from "../lib/api-client.ts";
import {
  findConfirmButton,
  findDocumentRow,
  findTourTarget,
  isTourTemplate,
  TourTarget,
  type TourTargetType,
} from "../lib/first-passport-tour.ts";
import { DOCUMENTS_PER_PAGE } from "../lib/pagination.ts";
import type { SpotlightStation } from "../lib/tour-spotlight.ts";
import { useFirstPassportTourStore } from "../stores/first-passport-tour.ts";
import { useAasUtils } from "./aas-utils.ts";

const { Draft, Published, Archived } = DigitalProductDocumentStatusDto;

export type Station =
  // on the passport list
  | "openTemplates"
  // on the template list
  | "template"
  | "openPassports"
  // on the passport list
  | "add"
  | "choose"
  | "create"
  // in the editor of the sample passport
  | "values"
  | "qrCode"
  | "delete"
  | "confirmDelete"
  | "notDeletable"
  // back on the passport list
  | "done";

/** What the cards and controls of the stations do. The tour decides what follows. */
export type StationActions = {
  enter: (station: Station) => void;
  enterDeletion: () => void;
  onCreate: () => void;
  onDelete: () => void;
  isSampleBlank: () => boolean;
  end: () => void;
};

/** The templates the user can create a passport from, newest first. */
export async function fetchUsableTemplates(
  limit: number,
  populate?: string[],
): Promise<TemplateDto[]> {
  const { data } = await apiClient.dpp.templates.getAll({
    pagination: { limit },
    ...(populate && { populate }),
    filter: { status: [Draft, Published] },
  });
  return data.result;
}

/** What each station of the tour highlights and says. */
export function useFirstPassportStations(actions: StationActions) {
  const { t } = useI18n();
  const store = useFirstPassportTourStore();
  const { parseDisplayNameFromEnvironment } = useAasUtils();

  const texts = (key: string, params: { control?: string; template?: string } = {}) => ({
    title: t(`tour.firstPassport.${key}.title`, params),
    text: t(`tour.firstPassport.${key}.text`, params),
  });

  const usable = (target: TourTargetType) => ({
    target: () => findTourTarget(target),
    isTargetUsable: true,
  });

  const next = (onClick: () => void) => ({ label: t("tour.firstPassport.next"), onClick });
  const finish = () => ({ label: t("tour.firstPassport.finish"), onClick: actions.end });

  /** The template the tour talks about, among those on the first page. */
  async function pickTemplate(fetchPage: () => Promise<TemplateDto[]>) {
    try {
      const templates = await fetchPage();
      const template = templates.find(isTourTemplate) ?? templates[0];
      return (
        template && {
          id: template.id,
          name: parseDisplayNameFromEnvironment(template.environment),
        }
      );
    } catch (error) {
      // The tour does without: it goes on as if there was no template
      console.error("Failed to load the templates for the tour", error);
      return undefined;
    }
  }

  const populate = [Populates.assetAdministrationShells];

  /** As the template list loads it: archived templates take up room there, but do not count. */
  async function fetchListedTemplates(): Promise<TemplateDto[]> {
    const { data } = await apiClient.dpp.templates.getAll({
      pagination: { limit: DOCUMENTS_PER_PAGE },
      populate,
    });
    return data.result.filter(
      ({ lastStatusChange }) => lastStatusChange.currentStatus !== Archived,
    );
  }

  async function describeTemplate(): Promise<SpotlightStation | Station> {
    const template = await pickTemplate(fetchListedTemplates);
    // Without one in the list there is no row to explain
    if (!template) return "openPassports";
    return {
      ...texts("template", { template: template.name }),
      target: () => findDocumentRow(template.id),
      next: next(() => actions.enter("openPassports")),
    };
  }

  async function describeChoice(): Promise<SpotlightStation> {
    const template = await pickTemplate(() => fetchUsableTemplates(DOCUMENTS_PER_PAGE, populate));
    return {
      ...(template
        ? texts("chooseTemplate", { template: template.name })
        : texts("chooseBlank", { control: t("passports.blank") })),
      ...usable(TourTarget.ChooseTemplate),
      // The options open below
      side: "top",
      // The dialog remembers the choice when it is closed and opened again
      ...(store.createDialog?.choice && { next: next(() => actions.enter("create")) }),
    };
  }

  const descriptions: Record<
    Station,
    () => SpotlightStation | Promise<SpotlightStation | Station>
  > = {
    openTemplates: () => ({
      ...texts("openTemplates", { control: t("templates.label", 2) }),
      ...usable(TourTarget.TemplatesLink),
    }),
    template: describeTemplate,
    openPassports: () => ({
      ...texts("openPassports", { control: t("passports.label", 2) }),
      ...usable(TourTarget.PassportsLink),
    }),
    add: () => ({
      ...texts("add", { control: t("common.add") }),
      ...usable(TourTarget.AddPassport),
    }),
    choose: describeChoice,
    create: () => ({
      ...texts("create", { control: t("common.create") }),
      ...usable(TourTarget.CreatePassport),
      onTargetClick: actions.onCreate,
    }),
    values: () => ({
      ...texts(actions.isSampleBlank() ? "valuesBlank" : "values"),
      target: () => findTourTarget(TourTarget.PassportValues),
      next: next(() => actions.enter("qrCode")),
    }),
    qrCode: () => ({
      ...texts("qrCode", { control: t("common.qrCode") }),
      target: () => findTourTarget(TourTarget.QrCode),
      next: next(actions.enterDeletion),
    }),
    delete: () => ({
      ...texts("delete"),
      ...usable(TourTarget.DeleteDocument),
      onTargetClick: () => actions.enter("confirmDelete"),
    }),
    confirmDelete: () => ({
      ...texts("confirmDelete", { control: t("common.remove") }),
      target: findConfirmButton,
      isTargetUsable: true,
      onTargetClick: actions.onDelete,
    }),
    notDeletable: () => ({ ...texts("notDeletable"), next: finish() }),
    done: () => ({ ...texts("done", { control: t("common.add") }), next: finish() }),
  };

  /** Answers another station when there is nothing to show at this one. */
  const describe = async (station: Station) => descriptions[station]();

  return { describe };
}
