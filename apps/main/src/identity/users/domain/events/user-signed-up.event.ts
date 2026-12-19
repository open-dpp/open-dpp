export const USER_SIGNED_UP_EVENT = "user.signed-up";

/**
 * A visitor signed up on the sign-up page and now has a User. `cookieHeader` is the sign-up
 * request's `Cookie` header, so a listener can tie the new User to what that browser carries. It
 * holds every cookie of that browser, the new sign-in's among them: a listener reads its own
 * cookie only, and never stores or logs the header.
 */
export class UserSignedUpEvent {
  private constructor(
    public readonly userId: string,
    public readonly cookieHeader: string | undefined,
  ) {}

  static create(data: { userId: string; cookieHeader: string | undefined }): UserSignedUpEvent {
    return new UserSignedUpEvent(data.userId, data.cookieHeader);
  }
}
