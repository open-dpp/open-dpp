import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import { authClient } from "../auth-client.ts";
import { navigateTo } from "../lib/navigation.ts";
import { RUNTIME_CONFIG } from "../runtime-config.ts";
import { useOrganizationsStore } from "../stores/organizations.ts";

export interface PresentationMenuItem {
  readonly label: string;
  readonly icon: string;
  readonly command: () => void;
}

export function usePresentationMenu() {
  const { t } = useI18n();
  const route = useRoute();
  const router = useRouter();
  const { customDomain } = RUNTIME_CONFIG;
  // Visitors of a custom domain are always anonymous, and it has no route to ask for a session
  const session = customDomain ? undefined : authClient.useSession();
  const organizationsStore = useOrganizationsStore();

  const permalink = computed(() => String(route.params.permalink ?? ""));

  /** False on the page that says there is no passport. */
  const hasPassport = computed<boolean>(() => permalink.value !== "");

  const isSignedIn = computed<boolean>(() => {
    return session?.value?.data != null;
  });

  function navigateToPassportView() {
    router.push({ name: "PRESENTATION_VIEW", params: { permalink: permalink.value } });
  }

  function navigateToAiChat() {
    router.push({ name: "PRESENTATION_VIEW_CHAT", params: { permalink: permalink.value } });
  }

  // Guests and members sign in on the page they came from and return to it. Nobody can sign in on
  // a custom domain, so from there they get to the same page on the instance.
  function signIn() {
    if (customDomain) {
      navigateTo(signInUrlOnInstance(customDomain.instanceUrl));
      return;
    }
    router.push({
      name: "Signin",
      query: { redirect: encodeURIComponent(window.location.origin + route.fullPath) },
    });
  }

  function signInUrlOnInstance(instanceUrl: string): string {
    const url = new URL("/signin", instanceUrl);
    if (hasPassport.value) {
      // Encoded once more by the query, as the router does for the sign-in on the instance
      url.searchParams.set("redirect", encodeURIComponent(`${instanceUrl}/p${route.fullPath}`));
    }
    return url.href;
  }

  function backToApp() {
    router.push("/");
  }

  // Signs out and comes back to this page as a visitor without a session
  function signOut() {
    router.push({
      name: "Signout",
      query: { redirect: encodeURIComponent(window.location.origin + route.fullPath) },
    });
  }

  // Without an app there is no profile in it: the one without the app structure
  function openProfile() {
    router.push({
      name: "GuestProfile",
      query: { redirect: encodeURIComponent(window.location.origin + route.fullPath) },
    });
  }

  // The app belongs to the organizations the user is a member of. A guest without any has none.
  const hasApp = computed<boolean>(() => organizationsStore.organizations.length > 0);

  const menuItems = computed<PresentationMenuItem[]>(() => {
    const items: PresentationMenuItem[] = hasPassport.value
      ? [
          {
            label: t("presentation.toPass"),
            icon: "icon-[mingcute--home-3-line]",
            command: () => {
              navigateToPassportView();
            },
          },
          {
            label: t("presentation.chatWithAI"),
            icon: "icon-[mingcute--messages-square-line]",
            command: () => {
              navigateToAiChat();
            },
          },
        ]
      : [];

    if (isSignedIn.value) {
      return [
        ...items,
        ...(hasApp.value
          ? [
              {
                label: t("presentation.backToApp"),
                icon: "icon-[mingcute--arrow-left-line]",
                command: () => {
                  backToApp();
                },
              },
            ]
          : []),
        ...(hasApp.value
          ? []
          : [
              {
                label: t("user.profile"),
                icon: "icon-[mingcute--user-3-line]",
                command: () => {
                  openProfile();
                },
              },
            ]),
        {
          label: t("user.logout"),
          icon: "icon-[mingcute--exit-line]",
          command: () => {
            signOut();
          },
        },
      ];
    }

    return [
      ...items,
      {
        label: t("auth.signin.button"),
        icon: "icon-[mingcute--entrance-line]",
        command: () => {
          signIn();
        },
      },
    ];
  });

  return { permalink, hasPassport, menuItems, navigateToAiChat };
}
