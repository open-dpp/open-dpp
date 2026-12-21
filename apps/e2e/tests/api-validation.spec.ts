import { expect, test } from "@playwright/test";
import { ApiBase } from "./config";

/**
 * No backend spec boots the production bootstrap (apps/main/src/main.ts), so this is the one
 * check that the running application validates route parameters against their schema.
 */
test("the API answers a path parameter its schema rejects with 400", async ({ request }) => {
  const response = await request.get(`${ApiBase}/p/Not_A_Slug`);

  expect(response.status()).toBe(400);
  expect(await response.json()).toEqual({
    statusCode: 400,
    error: "Bad Request",
    message: ["Must be a UUID or a kebab-case slug (2-64 chars, lowercase alphanumerics)"],
  });
});
