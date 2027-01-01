import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadRuntimeConfig } from "./runtime-config.ts";

const INSTANCE_API = "https://cloud.example.com/api";

const fetchMock = vi.fn();
const consoleError = vi.spyOn(console, "error");

function respondWith(config: unknown) {
  fetchMock.mockResolvedValue({ json: async () => config });
}

describe("loadRuntimeConfig", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
    consoleError.mockReset().mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("takes the API from /config.json on the instance", async () => {
    respondWith({ API_URL: INSTANCE_API });

    await expect(
      loadRuntimeConfig({ buildTimeApiUrl: undefined, origin: "https://cloud.example.com" }),
    ).resolves.toEqual({ apiUrl: INSTANCE_API, customDomain: null });
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith("/config.json");
  });

  it("uses the API of the domain itself on a custom domain, and keeps the instance's address", async () => {
    respondWith({ API_URL: INSTANCE_API, CUSTOM_DOMAIN: "passports.acme.com" });

    await expect(
      loadRuntimeConfig({ buildTimeApiUrl: undefined, origin: "https://passports.acme.com" }),
    ).resolves.toEqual({
      apiUrl: "https://passports.acme.com/api",
      customDomain: { instanceUrl: "https://cloud.example.com" },
    });
  });

  it("recognizes a custom domain also when the API is known from the build", async () => {
    respondWith({ API_URL: "http://localhost:3000/api", CUSTOM_DOMAIN: "passports.acme.test" });

    await expect(
      loadRuntimeConfig({
        buildTimeApiUrl: "http://localhost:3000/api",
        origin: "http://passports.acme.test:3000",
      }),
    ).resolves.toEqual({
      apiUrl: "http://passports.acme.test:3000/api",
      customDomain: { instanceUrl: "http://localhost:3000" },
    });
  });

  it("asks for nothing when the page comes from where the build says the API is", async () => {
    await expect(
      loadRuntimeConfig({
        buildTimeApiUrl: "http://localhost:3000/api",
        origin: "http://localhost:3000",
      }),
    ).resolves.toEqual({ apiUrl: "http://localhost:3000/api", customDomain: null });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("keeps the API from the build when the dev server answers with its start page", async () => {
    fetchMock.mockResolvedValue({
      json: async () => {
        throw new SyntaxError("Unexpected token '<'");
      },
    });

    await expect(
      loadRuntimeConfig({
        buildTimeApiUrl: "http://localhost:3000/api",
        origin: "http://localhost:5173",
      }),
    ).resolves.toEqual({ apiUrl: "http://localhost:3000/api", customDomain: null });
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("logs the error when the address of the API stays unknown", async () => {
    fetchMock.mockRejectedValue(new Error("offline"));

    await expect(
      loadRuntimeConfig({ buildTimeApiUrl: undefined, origin: "https://cloud.example.com" }),
    ).resolves.toEqual({ apiUrl: "", customDomain: null });
    expect(consoleError).toHaveBeenCalledOnce();
  });
});
