import { describe, expect, it } from "vitest";
import { buildOpenApiDocumentation } from "./index";

describe("customDomainPaths", () => {
  const { paths, components } = buildOpenApiDocumentation();

  it("documents every endpoint of the custom domains", () => {
    const documented = Object.entries(paths)
      .filter(([path]) => path.startsWith("/custom-domain"))
      .map(([path, operations]) => [path, Object.keys(operations)]);

    expect(Object.fromEntries(documented)).toEqual({
      "/custom-domain": ["get", "put", "delete"],
      "/custom-domain/check": ["post"],
      "/custom-domains": ["get"],
      "/custom-domains/check": ["get"],
      "/custom-domains/{hostname}": ["delete"],
    });
  });

  it("asks for the hostname in the query of the certificate check, without authentication", () => {
    const check = paths["/custom-domains/check"]?.get;

    expect(check?.parameters).toEqual([
      expect.objectContaining({ in: "query", name: "domain", required: true }),
    ]);
    expect(check?.security).toEqual([]);
  });

  it("protects the list with a bearer token of its own", () => {
    expect(paths["/custom-domains"]?.get?.security).toEqual([{ customDomainsListToken: [] }]);
    expect(components?.securitySchemes?.customDomainsListToken).toMatchObject({
      type: "http",
      scheme: "bearer",
    });
  });
});
