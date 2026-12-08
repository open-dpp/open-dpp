import type { APIRequestContext } from "@playwright/test";
import { AuthBase, EnvConfig } from "../config";
import { expect, test } from "../fixtures";
import { GuestProfilePage } from "../guest-access/guest-profile.page";
import type { DisposableUser } from "../helpers/disposable-user";
import { DeleteAccountCard } from "./delete-account.page";

const PROFILE = `${EnvConfig.OPEN_DPP_URL}/profile`;
const GUEST_PROFILE = `${EnvConfig.OPEN_DPP_URL}/guest-profile`;

async function expectSignInRefused(request: APIRequestContext, user: DisposableUser["user"]) {
  const signIn = await request.post(`${AuthBase}/sign-in/email`, {
    headers: { Origin: EnvConfig.OPEN_DPP_URL },
    data: { email: user.email, password: user.password },
  });
  expect(signIn.status()).toBe(401);
}

test("a user deletes their own account and cannot sign in with it any more", async ({
  makeDisposableUser,
  request,
}) => {
  const { page, user } = await makeDisposableUser();
  const deleteAccountCard = new DeleteAccountCard(page);

  await page.goto(PROFILE);
  await deleteAccountCard.deleteAccountWith(user.password);

  await deleteAccountCard.expectAccountDeleted();
  await expectSignInRefused(request, user);
});

test("a user without an organization deletes their own account on the guest profile", async ({
  makeDisposableUser,
  request,
}) => {
  const { page, user } = await makeDisposableUser();
  const guestProfile = new GuestProfilePage(page);
  const deleteAccountCard = new DeleteAccountCard(page);

  await page.goto(GUEST_PROFILE);
  await guestProfile.expectShown();
  await deleteAccountCard.deleteAccountWith(user.password);

  await deleteAccountCard.expectAccountDeleted();
  await expectSignInRefused(request, user);
});
