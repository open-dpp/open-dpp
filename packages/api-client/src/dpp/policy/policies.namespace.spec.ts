import { describe, expect, it, vi } from "vitest";
import { PolicyKeyList } from "@open-dpp/dto";
import { PoliciesNamespace } from "./policies.namespace";

function makeNamespace() {
  const get = vi.fn().mockResolvedValue({ data: {} });
  const patch = vi.fn().mockResolvedValue({ data: {} });
  const post = vi.fn().mockResolvedValue({ data: {} });
  const axios = { get, patch, post } as any;
  return { ns: new PoliciesNamespace(axios), axios };
}

describe("PoliciesNamespace", () => {
  it("get() calls GET /policies", async () => {
    const { ns, axios } = makeNamespace();
    await ns.get("org-1");
    expect(axios.get).toHaveBeenCalledWith("/policies/organizations/org-1");
  });

  it("setLimits() calls PATCH /policies/organizations/:organizationId/limits with verbatim body", async () => {
    const { ns, axios } = makeNamespace();
    const limits = { [PolicyKeyList.AI_TOKEN_QUOTA]: 1000 };

    await ns.setLimits("org-1", limits);

    expect(axios.patch).toHaveBeenCalledWith("/policies/organizations/org-1/limits", limits);
  });

  it("setLimits() passes through every given policy key", async () => {
    const { ns, axios } = makeNamespace();
    const limits = {
      [PolicyKeyList.AI_TOKEN_QUOTA]: 1000,
      [PolicyKeyList.MEDIA_STORAGE_LIMIT]: 500,
    };

    await ns.setLimits("org-2", limits);

    expect(axios.patch).toHaveBeenCalledWith("/policies/organizations/org-2/limits", limits);
  });

  it("recount() calls POST /policies/organizations/:organizationId/recount without a body", async () => {
    const { ns, axios } = makeNamespace();

    await ns.recount("org-1");

    expect(axios.post).toHaveBeenCalledWith("/policies/organizations/org-1/recount");
  });

  it("recount() answers with the utilization the server returns", async () => {
    const { ns, axios } = makeNamespace();
    const utilization = { [PolicyKeyList.PASSPORT_CREATE_LIMIT]: { limit: 50, used: 12 } };
    axios.post.mockResolvedValue({ data: utilization });

    const response = await ns.recount("org-1");

    expect(response.data).toEqual(utilization);
  });
});
