import { describe, expect, it } from "vitest";
import { HmacAccessCodeHasher } from "./hmac-access-code-hasher";

describe("HmacAccessCodeHasher", () => {
  it("gives the HMAC-SHA-256 of the purpose and the characters, keyed with the secret", () => {
    const hasher = new HmacAccessCodeHasher("test-secret");

    // printf '%s' 'open-dpp challenge-mode access-code:K7MQ4XRT' \
    //   | openssl dgst -sha256 -hmac 'test-secret' -binary | openssl base64 -A | tr '+/' '-_' | tr -d '='
    expect(hasher.hash("K7MQ4XRT")).toBe("CkItjnRYOhdwgx131xggeGPtcMbD1ig87umkCr0bVeU");
  });

  it("gives another hash under another secret, so the database alone reveals no code", () => {
    expect(new HmacAccessCodeHasher("other-secret").hash("K7MQ4XRT")).not.toBe(
      new HmacAccessCodeHasher("test-secret").hash("K7MQ4XRT"),
    );
  });
});
