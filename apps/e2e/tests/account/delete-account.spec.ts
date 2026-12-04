import { AuthBase, EnvConfig } from "../config";
import { expect, test } from "../fixtures";

const PROFILE = `${EnvConfig.OPEN_DPP_URL}/profile`;

test("a user deletes their own account and cannot sign in with it any more", async ({
  makeDisposableUser,
  request,
}) => {
  const { page, user } = await makeDisposableUser();

  await page.goto(PROFILE);
  await page.getByTestId("delete-account-open").click();
  await page.getByTestId("delete-account-password").fill(user.password);
  await page.getByTestId("delete-account-submit").click();

  await page.waitForURL((url) => url.pathname.endsWith("/signin"), { timeout: 15000 });
  await expect(page.getByText("Dein Konto wurde gelöscht")).toBeVisible();

  const signIn = await request.post(`${AuthBase}/sign-in/email`, {
    headers: { Origin: EnvConfig.OPEN_DPP_URL },
    data: { email: user.email, password: user.password },
  });
  expect(signIn.status()).toBe(401);
});
