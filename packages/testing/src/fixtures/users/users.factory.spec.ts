import { describe, expect, it } from "vitest";
import { UserDtoSchema } from "@open-dpp/dto";
import { usersPlainFactory } from "./users.factory";

describe("usersPlainFactory", () => {
  it("builds a User that parses against UserDtoSchema, with a verified email address", () => {
    const user = usersPlainFactory.build();

    expect(UserDtoSchema.parse(user)).toEqual(user);
    expect(user.emailVerified).toBe(true);
  });

  it("builds a User whose email address is not verified yet when asked to", () => {
    const user = usersPlainFactory.build({ emailVerified: false });

    expect(UserDtoSchema.parse(user)).toEqual(user);
    expect(user.emailVerified).toBe(false);
  });

  it("gives every User their own id and email address", () => {
    const [first, second] = usersPlainFactory.buildList(2);

    expect(first.id).not.toBe(second.id);
    expect(first.email).not.toBe(second.email);
  });
});
