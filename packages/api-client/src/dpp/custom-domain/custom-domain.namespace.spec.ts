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

  it("set → PUT /custom-domain with the hostname", async () => {
    const { ns, axios } = makeNamespace();
    await ns.set({ hostname: "passports.example.com" });
    expect(axios.put).toHaveBeenCalledWith("/custom-domain", {
      hostname: "passports.example.com",
    });
  });

  it("remove → DELETE /custom-domain", async () => {
    const { ns, axios } = makeNamespace();
    await ns.remove();
    expect(axios.delete).toHaveBeenCalledWith("/custom-domain");
  });

  it("check → POST /custom-domain/check", async () => {
    const { ns, axios } = makeNamespace();
    await ns.check();
    expect(axios.post).toHaveBeenCalledWith("/custom-domain/check");
  });
});
