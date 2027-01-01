import { describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import { CUSTOM_DOMAIN_ROUTES } from "./custom-domain";

vi.mock("../../stores/layout", () => ({ useLayoutStore: () => ({}) }));

const router = createRouter({ history: createMemoryHistory(), routes: CUSTOM_DOMAIN_ROUTES });

describe("CUSTOM_DOMAIN_ROUTES", () => {
  it("shows a passport right under the domain", () => {
    expect(router.resolve("/my-product")).toMatchObject({
      name: "PRESENTATION_VIEW",
      params: { permalink: "my-product" },
    });
    expect(router.resolve("/my-product/chat")).toMatchObject({
      name: "PRESENTATION_VIEW_CHAT",
      params: { permalink: "my-product" },
    });
  });

  it.each(["/", "/organizations/create", "/p/my-product/unknown", "/a/b/c"])(
    "says that there is no passport at %s",
    (path) => {
      expect(router.resolve(path).name).toBe("PRESENTATION_404");
    },
  );

  it("leads by name to the page that says so", () => {
    expect(
      router.resolve({ name: "PRESENTATION_404", query: { permalink: "unknown" } }).fullPath,
    ).toBe("/?permalink=unknown");
  });

  it("has only public routes in the presentation layout", () => {
    for (const route of CUSTOM_DOMAIN_ROUTES) {
      expect(route.meta).toEqual({ layout: "presentation", public: true });
    }
  });
});
