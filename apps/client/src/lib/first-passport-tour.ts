import type { TemplateDto } from "@open-dpp/dto";
import { EuSemanticVersionDto, ProductGroupDto, ProductSubGroupDto } from "@open-dpp/dto";

/**
 * Raise it when the tour has changed so much that users who know the old one should be offered it
 * again: a state saved for a lower version counts as "not started".
 */
export const FIRST_PASSPORT_TOUR_VERSION = 1;

/** Below this width the sidebar, which the tour leads through, is hidden (Tailwind's `lg`). */
export const FIRST_PASSPORT_TOUR_MIN_WIDTH = 1024;

/** How many templates the template list and the template select show at first. */
export const TEMPLATES_ON_FIRST_PAGE = 10;

/** The template the tour is written for: batteries of light means of transport, February 2027. */
export function isTourTemplate({ euSemantic }: Pick<TemplateDto, "euSemantic">): boolean {
  return (
    euSemantic?.productGroup.code === ProductGroupDto.Battery &&
    euSemantic.productSubGroup?.code === ProductSubGroupDto.LightMeansOfTransport &&
    euSemantic.productSubGroup.version === EuSemanticVersionDto.v0_1_0_Feb27
  );
}

/**
 * The controls the tour highlights by name. The component that renders one puts the name into its
 * `data-tour` attribute.
 */
export const TourTarget = {
  TemplatesLink: "templates-link",
  PassportsLink: "passports-link",
  AddPassport: "add-passport",
  ChooseTemplate: "choose-template",
  CreatePassport: "create-passport",
  PassportValues: "passport-values",
  QrCode: "qr-code",
  DeletePassport: "delete-passport",
} as const;
export type TourTargetType = (typeof TourTarget)[keyof typeof TourTarget];

export function findTourTarget(target: TourTargetType): Element | null {
  return document.querySelector(`[data-tour="${target}"]`);
}

/** The row of the document in the shown list, or the first row when it is not among them. */
export function findDocumentRow(documentId: string | undefined): Element | null {
  const cells = [...document.querySelectorAll<HTMLElement>("[data-document-id]")];
  const cell = cells.find(({ dataset }) => dataset.documentId === documentId) ?? cells[0];
  return cell?.closest("tr") ?? null;
}

/** The confirmation is shared by the whole application, so it has no name of the tour's own. */
export function findConfirmButton(): Element | null {
  return document.querySelector(".p-confirmdialog-accept-button");
}
