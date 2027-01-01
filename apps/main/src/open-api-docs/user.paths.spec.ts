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

describe("request bodies of the user paths", () => {
  const document = buildOpenApiDocumentation();

  it.each([
    ["post", "/users"],
    ["patch", "/users/me"],
    ["delete", "/users/me"],
    ["post", "/users/me/email-change"],
    ["put", "/users/me/tours/{tour}"],
    ["post", "/users/email-change/revoke"],
    ["patch", "/users/{id}/role"],
  ] as const)("documents the body of %s %s as required", (method, path) => {
    expect(document.paths?.[path]?.[method]?.requestBody).toMatchObject({ required: true });
  });

  it("documents the body of POST /users/me/resend-verification-email as optional", () => {
    const requestBody = document.paths?.["/users/me/resend-verification-email"]?.post?.requestBody;

    expect(requestBody).toHaveProperty("content");
    expect(requestBody).not.toHaveProperty("required", true);
  });
});
