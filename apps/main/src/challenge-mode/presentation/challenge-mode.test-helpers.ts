import { randomUUID } from "node:crypto";
import type request from "supertest";
import { baseElement, buildEmptyExportPayload } from "../../../test/export-payload.fixtures";
import { LIGHT_MEANS_OF_TRANSPORT_TEMPLATE_IDS } from "../domain/definitions/light-means-of-transport";
import { API_PATH } from "../../identity/auth/infrastructure/oauth-provider/auth.test.context";
import { CHALLENGE_COOKIE_NAME } from "./challenge-cookie";

export const SESSIONS_PATH = `${API_PATH}/challenge-mode/sessions`;
export const ACCESS_CODES_PATH = `${API_PATH}/challenge-mode/access-codes`;
export const SETTINGS_PATH = `${API_PATH}/instance-settings`;
/** Work after the response (sign-out, switching off, listeners) runs in the background, slowly under load. */
export const BACKGROUND_WORK = { timeout: 10_000, interval: 100 } as const;

export function availabilityPath(challengeId: string) {
  return `${API_PATH}/challenge-mode/challenges/${challengeId}/availability`;
}

/** A template file with a shell of the given asset, as the official repository serves them. */
export function templateFile(globalAssetId: string | null) {
  const payload = buildEmptyExportPayload("Type");
  payload.environment.assetAdministrationShells[0].assetInformation.globalAssetId =
    globalAssetId as null;
  return payload;
}

function property(idShort: string, valueType: "String" | "Double", value: string) {
  return { ...baseElement(), modelType: "Property", idShort, valueType, value, valueId: null };
}

/**
 * The battery Template for Light Means of Transport as First Passport reads it: the paths and
 * example values of the official file's `identifiersAndProductData`, and nothing else of it.
 */
export function batteryTemplateFile(globalAssetId: string) {
  const payload = templateFile(globalAssetId);
  const [shell] = payload.environment.assetAdministrationShells;
  const submodelId = randomUUID();
  const submodelReference = {
    type: "ModelReference",
    referredSemanticId: null,
    keys: [{ type: "Submodel", value: submodelId }],
  };
  const submodel = {
    ...baseElement(),
    id: submodelId,
    idShort: "identifiersAndProductData",
    administration: null,
    kind: null,
    submodelElements: [
      property("batteryModelIdentifier", "String", "VB-E36-14"),
      {
        ...baseElement(),
        modelType: "SubmodelElementCollection",
        idShort: "batteryMass",
        value: [
          property("gramKilogramUnit", "String", "kg"),
          property("gramKilogramValue", "Double", "2.6"),
        ],
      },
    ],
  };
  return {
    ...payload,
    environment: {
      ...payload.environment,
      assetAdministrationShells: [{ ...shell, submodels: [submodelReference] }],
      submodels: [submodel],
    },
  };
}

/** Serves template files from memory instead of GitHub, optionally slowly. */
export class FakeOfficialTemplates {
  files: Record<string, unknown> = {};
  delayMs = 0;

  async listTemplateFileNames(): Promise<string[]> {
    return Object.keys(this.files);
  }

  async fetchTemplateFile(fileName: string): Promise<unknown> {
    if (this.delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, this.delayMs));
    }
    return this.files[fileName];
  }

  serveLightMeansOfTransport() {
    this.files = {
      "battery-lmt.json": batteryTemplateFile(LIGHT_MEANS_OF_TRANSPORT_TEMPLATE_IDS[0]),
      "textile.json": templateFile("urn:example:textile"),
    };
    this.delayMs = 0;
  }
}

/** The `name=value` pairs a browser would send after these `Set-Cookie` headers. */
export function browserCookies(setCookies: readonly string[], before = ""): string {
  const jar = new Map(
    before
      .split("; ")
      .filter(Boolean)
      .map((pair) => [pair.slice(0, pair.indexOf("=")), pair] as const),
  );
  for (const setCookie of setCookies) {
    const pair = setCookie.split(";")[0];
    const name = pair.slice(0, pair.indexOf("="));
    const expired = /max-age=0(;|$)/i.test(setCookie) || pair.endsWith("=");
    if (expired) {
      jar.delete(name);
    } else {
      jar.set(name, pair);
    }
  }
  return [...jar.values()].join("; ");
}

export function setCookiesOf(response: request.Response): string[] {
  const header = response.headers["set-cookie"] as unknown;
  if (!header) {
    return [];
  }
  return Array.isArray(header) ? header : [String(header)];
}

export function challengeCookieOf(response: request.Response): string | undefined {
  return setCookiesOf(response).find((setCookie) =>
    setCookie.startsWith(`${CHALLENGE_COOKIE_NAME}=`),
  );
}
