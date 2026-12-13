import { randomUUID } from "node:crypto";
import { UserRole, UserRoleType } from "./user-role.enum";
import { DisplayLanguage, DisplayLanguageType } from "@open-dpp/dto";
import { isNonBlankString } from "../../../lib/non-blank-string";

export interface UserCreateProps {
  email: string;
  firstName: string;
  lastName: string;
  name?: string;
  image?: string;
  emailVerified?: boolean;
  role?: UserRoleType;
  banned?: boolean;
  banReason?: string | null;
  banExpires?: Date | null;
  preferredLanguage?: DisplayLanguageType;
}

export type UserDbProps = Omit<UserCreateProps, "firstName" | "lastName"> & {
  firstName: string | null;
  lastName: string | null;
  id: string;
  createdAt: Date;
  updatedAt: Date;
  role: UserRoleType;
  preferredLanguage: DisplayLanguageType;
};

/**
 * The display name a User shows: first and last name joined by a space, blank or
 * missing parts left out, `null` when neither is usable. The one place the rule lives;
 * the better-auth boundary (`fillMissingDisplayName`) reuses it instead of restating it.
 */
export function deriveDisplayName(firstName: unknown, lastName: unknown): string | null {
  const name = [firstName, lastName]
    .filter(isNonBlankString)
    .map((part) => part.trim())
    .join(" ");
  return name || null;
}

export class User {
  public readonly id: string;
  public readonly email: string;
  public readonly firstName: string | null;
  public readonly lastName: string | null;
  public readonly name: string | null;
  public readonly image: string | null;
  public readonly emailVerified: boolean;
  public readonly createdAt: Date;
  public readonly updatedAt: Date;
  public readonly role: UserRoleType;
  public readonly banned: boolean;
  public readonly banReason: string | null;
  public readonly banExpires: Date | null;
  public readonly preferredLanguage: DisplayLanguageType;

  private constructor(
    id: string,
    email: string,
    firstName: string | null,
    lastName: string | null,
    image: string | null,
    emailVerified: boolean,
    createdAt: Date,
    updatedAt: Date,
    role: UserRoleType,
    banned: boolean,
    banReason: string | null,
    banExpires: Date | null,
    preferredLanguage: DisplayLanguageType,
  ) {
    this.id = id;
    this.email = email;
    this.firstName = firstName;
    this.lastName = lastName;
    this.name = deriveDisplayName(firstName, lastName);
    this.image = image;
    this.emailVerified = emailVerified;
    this.createdAt = createdAt;
    this.updatedAt = updatedAt;
    this.role = role;
    this.banned = banned;
    this.banReason = banReason;
    this.banExpires = banExpires;
    this.preferredLanguage = preferredLanguage;
  }

  public static create(data: UserCreateProps): User {
    const now = new Date();
    return new User(
      randomUUID(),
      data.email,
      data.firstName,
      data.lastName,
      data.image ?? null,
      data.emailVerified ?? false,
      now,
      now,
      data.role ?? UserRole.USER,
      !!data.banned,
      data.banReason ?? null,
      data.banExpires ?? null,
      data.preferredLanguage ?? DisplayLanguage.en,
    );
  }

  private copyWith(overrides: Partial<Omit<UserDbProps, "name">>): User {
    return new User(
      overrides.id ?? this.id,
      overrides.email ?? this.email,
      overrides.firstName !== undefined ? overrides.firstName : this.firstName,
      overrides.lastName !== undefined ? overrides.lastName : this.lastName,
      overrides.image !== undefined ? overrides.image : this.image,
      overrides.emailVerified ?? this.emailVerified,
      overrides.createdAt ?? this.createdAt,
      overrides.updatedAt ?? new Date(),
      overrides.role ?? this.role,
      overrides.banned ?? this.banned,
      overrides.banReason !== undefined ? overrides.banReason : this.banReason,
      overrides.banExpires !== undefined ? overrides.banExpires : this.banExpires,
      overrides.preferredLanguage ?? this.preferredLanguage,
    );
  }

  public withRole(role: UserRoleType): User {
    return this.copyWith({ role });
  }

  public withEmailVerified(emailVerified: boolean): User {
    return this.copyWith({ emailVerified });
  }

  public withName(firstName: string | null, lastName: string | null): User {
    if (firstName === this.firstName && lastName === this.lastName) {
      return this;
    }
    return this.copyWith({ firstName, lastName });
  }

  public withPreferredLanguage(preferredLanguage: DisplayLanguageType): User {
    if (preferredLanguage === this.preferredLanguage) {
      return this;
    }
    return this.copyWith({ preferredLanguage });
  }

  public static loadFromDb(data: UserDbProps): User {
    return new User(
      data.id,
      data.email,
      data.firstName,
      data.lastName,
      data.image ?? null,
      data.emailVerified ?? false,
      data.createdAt,
      data.updatedAt,
      data.role ?? UserRole.USER, // handles old user records without role
      data.banned ?? false,
      data.banReason ?? null,
      data.banExpires ?? null,
      data.preferredLanguage ?? DisplayLanguage.en,
    );
  }
}

/** What the modules that store rows about a User find those rows by: their id and their email. */
export type UserIdentity = Pick<User, "id" | "email">;
