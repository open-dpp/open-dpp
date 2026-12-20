import { expect } from "vitest";
import type { PassportDto } from "@open-dpp/dto";
import { AasRepository } from "../../aas/infrastructure/aas.repository";
import { SubmodelRepository } from "../../aas/infrastructure/submodel.repository";
import { API_PATH } from "../../identity/auth/infrastructure/oauth-provider/auth.test.context";
import { ORGANIZATION_ID_HEADER } from "../../identity/auth/presentation/decorators/organization-id.decorator";
import { PermalinkRepository } from "../../permalink/infrastructure/permalink.repository";
import { TemplateRepository } from "../../templates/infrastructure/template.repository";
import { LIGHT_MEANS_OF_TRANSPORT_TEMPLATE_IDS } from "../domain/definitions/light-means-of-transport";
import { CURRENT_PATH, type ParticipantTestApp } from "./challenge-participant.test-helpers";

export const PASSPORTS_PATH = `${API_PATH}/passports`;

/** What the Participant does in the back office during Your first passport, over HTTP. */
export function firstPassportActions(harness: ParticipantTestApp) {
  const { server, moduleRef } = harness;
  const templates = moduleRef.get(TemplateRepository, { strict: false });
  const shells = moduleRef.get(AasRepository, { strict: false });
  const submodels = moduleRef.get(SubmodelRepository, { strict: false });
  const permalinks = moduleRef.get(PermalinkRepository, { strict: false });

  /** The Template the official file with this shell asset became in the Organization. */
  async function templateIdOf(organizationId: string, globalAssetId: string): Promise<string> {
    const { items } = await templates.findAllByOrganizationId(organizationId);
    const shellsById = await shells.findByIds(
      items.flatMap((template) => template.environment.assetAdministrationShells),
    );
    const template = items.find((candidate) =>
      candidate.environment.assetAdministrationShells.some(
        (shellId) => shellsById.get(shellId)?.assetInformation.globalAssetId === globalAssetId,
      ),
    );
    expect(template).toBeDefined();
    return template!.id;
  }

  async function batteryTemplateIdOf(organizationId: string): Promise<string> {
    return templateIdOf(organizationId, LIGHT_MEANS_OF_TRANSPORT_TEMPLATE_IDS[0]);
  }

  /** As the Participant does it in the Passports list. */
  async function createPassport(cookie: string, organizationId: string, templateId: string) {
    const response = await server()
      .post(PASSPORTS_PATH)
      .set("Cookie", cookie)
      .set(ORGANIZATION_ID_HEADER, organizationId)
      .send({ templateId });
    expect(response.status).toBe(201);
    return response.body as PassportDto;
  }

  /** As the passport editor saves the battery's identifiers and product data. */
  async function editBatteryData(
    cookie: string,
    organizationId: string,
    passport: PassportDto,
    values: Record<string, unknown>,
  ) {
    const passportSubmodels = await submodels.findByIds(passport.environment.submodels);
    const submodel = [...passportSubmodels.values()].find(
      (candidate) => candidate.idShort === "identifiersAndProductData",
    );
    expect(submodel).toBeDefined();
    const response = await server()
      .patch(`${PASSPORTS_PATH}/${passport.id}/submodels/${btoa(submodel!.id)}/$value`)
      .set("Cookie", cookie)
      .set(ORGANIZATION_ID_HEADER, organizationId)
      .send(values);
    expect(response.status).toBe(200);
  }

  async function changeStatus(
    cookie: string,
    organizationId: string,
    passport: PassportDto,
    method: "Publish" | "Archive",
  ) {
    const response = await server()
      .put(`${PASSPORTS_PATH}/${passport.id}/status`)
      .set("Cookie", cookie)
      .set(ORGANIZATION_ID_HEADER, organizationId)
      .send({ method });
    expect(response.status).toBe(200);
  }

  async function permalinkIdOf(passport: PassportDto): Promise<string> {
    const [permalink] = await permalinks.findAllByPassportId(passport.id);
    expect(permalink).toBeDefined();
    return permalink.id;
  }

  /** As `useDataCarrier().download` reports a downloaded file. */
  function reportDownload(cookie: string, permalinkId: string, format: "svg" | "png") {
    return server()
      .post(`${CURRENT_PATH}/reports`)
      .set("Cookie", cookie)
      .send({ kind: "data-carrier-downloaded", permalinkId, format });
  }

  return {
    templateIdOf,
    batteryTemplateIdOf,
    createPassport,
    editBatteryData,
    changeStatus,
    permalinkIdOf,
    reportDownload,
  };
}
