import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import { describe, expect, it } from "vitest";
import type { BetterAuthHelper } from "../../../test/better-auth-helper";
import { ORGANIZATION_ID_HEADER } from "../../identity/auth/presentation/decorators/organization-id.decorator";
import { EuSemantic } from "../domain/eu-semantic";
import { batteryMarking, textileMarking } from "../domain/eu-semantic-fixtures.test-helpers";

type Options = {
  basePath: string;
  // a getter, because these only exist once the testing module of the spec has started
  globals: () => { app: INestApplication; betterAuthHelper: BetterAuthHelper };
  /** Persists a document with the given marking and returns its id. */
  save: (organizationId: string, euSemantic: EuSemantic) => Promise<string>;
};

/** How the list endpoint of templates or passports has to filter by the EU semantic marking. */
export function describeEuSemanticFilter({ basePath, globals, save }: Options) {
  describe("/GET with EU semantic marking filter", () => {
    async function setup() {
      const { betterAuthHelper, app } = globals();
      // a new organization, so that no other test's documents show up in the results
      const { org, userCookie } = await betterAuthHelper.createOrganizationAndUserWithCookie();
      const ids = {
        battery: await save(org.id, EuSemantic.fromPlain(batteryMarking)),
        textile: await save(org.id, EuSemantic.fromPlain(textileMarking)),
      };
      const get = (query: string) =>
        request(app.getHttpServer())
          .get(`${basePath}?${query}`)
          .set("Cookie", userCookie)
          .set(ORGANIZATION_ID_HEADER, org.id);
      return { ids, get };
    }

    it("filters by each query parameter", async () => {
      const { ids, get } = await setup();
      const find = async (query: string) =>
        (await get(query)).body.result.map((d: { id: string }) => d.id).sort();

      expect(await find("coreVersion=0.1.0")).toEqual([ids.textile]);
      expect(await find("productGroup=battery")).toEqual([ids.battery]);
      expect(await find("productGroupVersion=1.0.0-feb-27")).toEqual([ids.textile]);
      expect(await find("productSubGroup=evb")).toEqual([ids.battery]);
      expect(await find("productSubGroupVersion=1.0.0")).toEqual([ids.battery]);
      expect(await find("productGroup=battery&productGroup=textile")).toEqual(
        [ids.battery, ids.textile].sort(),
      );
      expect(await find("productGroup=textile&productSubGroup=evb")).toEqual([]);
    });

    it("returns the marking", async () => {
      const { get } = await setup();

      expect((await get("productGroup=battery")).body.result[0].euSemantic).toEqual(batteryMarking);
    });

    it.each([
      "coreVersion=2.0.1",
      "productGroup=batery",
      "productGroupVersion=1",
      "productSubGroup=ltm",
      "productSubGroupVersion=",
    ])("returns 400 for %s", async (query) => {
      const { get } = await setup();

      expect((await get(query)).status).toEqual(400);
    });
  });
}
