/**
 * Tries per minute and network wherever an Access Code is typed: single-use codes of 40 bits
 * cannot be guessed at this rate.
 */
export const ACCESS_CODE_RATE_LIMIT = { limit: 5, ttl: 60_000 } as const;
