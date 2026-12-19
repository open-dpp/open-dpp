import { createHmac } from "node:crypto";
import type { AccessCodeHasher } from "../../domain/access-code";

/** Keeps this use of the secret apart from every other HMAC keyed with it. */
const PURPOSE = "open-dpp challenge-mode access-code:";

/**
 * Hashes Access Codes with an HMAC keyed by a server secret. The hash is the same for the same code,
 * so a start can look a code up by it, and without the secret a copy of the database reveals no code.
 */
export class HmacAccessCodeHasher implements AccessCodeHasher {
  constructor(private readonly secret: string) {}

  hash(characters: string): string {
    return createHmac("sha256", this.secret).update(`${PURPOSE}${characters}`).digest("base64url");
  }
}
