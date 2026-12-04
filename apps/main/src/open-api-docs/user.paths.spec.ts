import { describe, expect, it } from "vitest";
import { buildOpenApiDocumentation } from "./index";

describe("userPaths", () => {
  const document = buildOpenApiDocumentation();

  it.each(["/users/me/resend-verification-email", "/users/{id}/resend-verification-email"])(
    "documents %s",
    (path) => {
      expect(document.paths?.[path]).toHaveProperty("post");
    },
  );
});

describe("deleting the own account", () => {
  const document = buildOpenApiDocumentation();

  it("documents DELETE /users/me as session only", () => {
    const operation = document.paths?.["/users/me"]?.delete;

    expect(operation?.responses).toHaveProperty("204");
    expect(operation?.security).toEqual([{ sessionAuth: [] }]);
  });
});
