import type { UserDto } from "@open-dpp/dto";
import { Factory } from "fishery";

/** A signed-up User as the API returns it. The email address is verified unless a test says otherwise. */
export const usersPlainFactory = Factory.define<UserDto>(({ sequence }) => ({
  id: `user-${sequence}`,
  email: `user-${sequence}@example.com`,
  firstName: "Jane",
  lastName: "Doe",
  name: "Jane Doe",
  image: null,
  emailVerified: true,
  preferredLanguage: "en",
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  updatedAt: new Date("2026-01-01T00:00:00.000Z"),
}));
