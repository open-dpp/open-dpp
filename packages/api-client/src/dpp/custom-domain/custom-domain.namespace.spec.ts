import { describe, expect, it, vi } from "vitest";
import { CustomDomainNamespace } from "./custom-domain.namespace";

function makeNamespace() {
  const axios = {
    get: vi.fn().mockResolvedValue({ data: {} }),
    put: vi.fn().mockResolvedValue({ data: {} }),
    post: vi.fn().mockResolvedValue({ data: {} }),
    delete: vi.fn().mockResolvedValue({ data: undefined }),
  };
  return { ns: new CustomDomainNamespace(axios as any), axios };
}

describe("CustomDomainNamespace", () => {
  it("get → GET /custom-domain", async () => {
    const { ns, axios } = makeNamespace();
    await ns.get();
    expect(axios.get).toHaveBeenCalledWith("/custom-domain");
  });

  it("set → PUT /custom-domain with the hostname and the one it replaces", async () => {
    const { ns, axios } = makeNamespace();
    const request = { hostname: "passports.example.com", replaces: "old.example.com" };
    await ns.set(request);
    expect(axios.put).toHaveBeenCalledWith("/custom-domain", request);
  });

  it("remove → DELETE /custom-domain with the hostname", async () => {
    const { ns, axios } = makeNamespace();
    await ns.remove("passports.example.com");
    expect(axios.delete).toHaveBeenCalledWith("/custom-domain", {
      params: { hostname: "passports.example.com" },
    });
  });

  it("check → POST /custom-domain/check", async () => {
    const { ns, axios } = makeNamespace();
    await ns.check();
    expect(axios.post).toHaveBeenCalledWith("/custom-domain/check");
  });
});
