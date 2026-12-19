import { randomInt, randomUUID } from "node:crypto";
import { ConflictError, ValueError } from "@open-dpp/exception";
import { z } from "zod";
import type { Challenge } from "./challenge";

/** Crockford's base32: no I, L, O or U, so a code survives being read aloud. 32 symbols, 5 bits each. */
const CODE_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const CODE_GROUP_LENGTH = 4;

/** An unused code stops working 7 days after it was issued. */
const ACCESS_CODE_VALIDITY_MS = 7 * 24 * 60 * 60 * 1000;

const HintSchema = z
  .string()
  .regex(new RegExp(`^[${CODE_ALPHABET}]{${CODE_GROUP_LENGTH}}$`), "must be four code characters");

const AccessCodePropsSchema = z
  .strictObject({
    id: z.string().min(1),
    challengeId: z.string().min(1),
    /** The hash of the eight characters without the hyphen; the code itself is never stored. */
    codeHash: z.string().min(1),
    /** The first four characters, which let an admin recognise the code in the list. */
    hint: HintSchema,
    issuedByUserId: z.string().min(1),
    issuedAt: z.date(),
    expiresAt: z.date(),
  })
  .refine((props) => props.expiresAt.getTime() > props.issuedAt.getTime(), {
    message: "An Access Code must expire after it was issued",
    path: ["expiresAt"],
  });
type AccessCodeProps = z.infer<typeof AccessCodePropsSchema>;
export type AccessCodePlain = AccessCodeProps;

/** What a code is at a given time; "used" follows once a Challenge Session can redeem it. */
export type AccessCodeState = "unused" | "expired";

/** Turns the eight characters of a code, without the hyphen, into what is stored. */
export interface AccessCodeHasher {
  hash(characters: string): string;
}

export interface AccessCodeIssueProps {
  challenge: Challenge;
  /** Whether Challenge Mode is on: while it is off nobody could use a code. */
  challengeModeEnabled: boolean;
  issuedByUserId: string;
  issuedAt: Date;
}

export interface IssuedAccessCode {
  accessCode: AccessCode;
  /** The code as the admin sees it once, `XXXX-XXXX`. Nothing stores it. */
  code: string;
}

function parseProps(props: unknown): AccessCodeProps {
  const result = AccessCodePropsSchema.safeParse(props);
  if (!result.success) {
    throw new ValueError(`Invalid Access Code: ${z.prettifyError(result.error)}`);
  }
  return result.data;
}

/** The two groups of a new random code, `["K7MQ", "4XRT"]`. */
function randomCodeGroups(): [string, string] {
  const group = () =>
    Array.from(
      { length: CODE_GROUP_LENGTH },
      () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)],
    ).join("");
  return [group(), group()];
}

/**
 * A one-time code an instance admin issues so that one Participant can start one Challenge
 * Session of one Challenge.
 */
export class AccessCode {
  private constructor(private readonly props: AccessCodeProps) {}

  /** Refused with a `ConflictError` while Challenge Mode is off. */
  static issue(props: AccessCodeIssueProps, hasher: AccessCodeHasher): IssuedAccessCode {
    if (!props.challengeModeEnabled) {
      throw new ConflictError("Challenge Mode is off, so no Access Code can be issued");
    }
    const [hint, rest] = randomCodeGroups();
    const accessCode = new AccessCode(
      parseProps({
        id: randomUUID(),
        challengeId: props.challenge.id,
        codeHash: hasher.hash(`${hint}${rest}`),
        hint,
        issuedByUserId: props.issuedByUserId,
        issuedAt: props.issuedAt,
        expiresAt: new Date(props.issuedAt.getTime() + ACCESS_CODE_VALIDITY_MS),
      }),
    );
    return { accessCode, code: `${hint}-${rest}` };
  }

  /** Throws a `ValueError` if the plain object is no valid Access Code. */
  static fromPlain(plain: unknown): AccessCode {
    return new AccessCode(parseProps(plain));
  }

  /** A deep copy, so nothing a caller changes reaches the Access Code. */
  toPlain(): AccessCodePlain {
    return structuredClone(this.props);
  }

  get id() {
    return this.props.id;
  }

  get challengeId() {
    return this.props.challengeId;
  }

  get codeHash() {
    return this.props.codeHash;
  }

  get hint() {
    return this.props.hint;
  }

  get issuedByUserId() {
    return this.props.issuedByUserId;
  }

  get issuedAt() {
    return new Date(this.props.issuedAt);
  }

  get expiresAt() {
    return new Date(this.props.expiresAt);
  }

  stateAt(now: Date): AccessCodeState {
    return now.getTime() < this.props.expiresAt.getTime() ? "unused" : "expired";
  }

  /** Only an unused code can be deleted by an admin; an expired one is left to cleanup. */
  assertDeletableAt(now: Date): void {
    const state = this.stateAt(now);
    if (state !== "unused") {
      throw new ConflictError(
        `Access Code ${this.props.id} is ${state}, only unused codes can be deleted`,
      );
    }
  }
}
