import type { RouteRecordRaw, RouterScrollBehavior } from "vue-router";
import { createRouter, createWebHistory } from "vue-router";
import { authClient } from "../auth-client.ts";

import { useIndexStore } from "../stores";
import { useLayoutStore } from "../stores/layout";
import { useOrganizationsStore } from "../stores/organizations.ts";
import { ADMIN_ROUTES } from "./routes/admin.ts";
import { AUTH_ROUTES } from "./routes/auth";
import { MEDIA_ROUTES } from "./routes/media";
import { ORGANIZATION_ROUTES } from "./routes/organizations";
import { PRESENTATION_ROUTES } from "./routes/presentation/presentation";
import { resolveAuthRedirect } from "./auth-guard.ts";
import { toRaw } from "vue";

// const MODE = import.meta.env.MODE;

export const routes: RouteRecordRaw[] = [
  {
    path: "/",
    redirect: () => {
      const indexStore = useIndexStore();
      const org = indexStore.selectedOrganization;

      if (org) {
        return `/organizations/${indexStore.selectedOrganization}/passports`;
      } else {
        return "/organizations/create"; // fallback
      }
    },
  },
  {
    path: "/signin",
    name: "Signin",
    component: () => import("../view/auth/Signin.vue"),
    meta: {
      layout: "none",
      public: true,
      onlyAnonymous: true,
    },
  },
  {
    path: "/signout",
    name: "Signout",
    component: () => import("../view/Logout.vue"),
    meta: {
      layout: "none",
      public: true,
    },
  },
  {
    path: "/signup",
    name: "Signup",
    component: () => import("../view/auth/Signup.vue"),
    meta: {
      layout: "none",
      public: true,
      onlyAnonymous: true,
    },
  },
  {
    path: "/password-reset",
    name: "PasswordReset",
    component: () => import("../view/auth/PasswordReset.vue"),
    meta: {
      layout: "none",
      public: true,
    },
  },
  {
    path: "/password-reset-request",
    name: "PasswordResetRequest",
    component: () => import("../view/auth/PasswordResetRequest.vue"),
    meta: {
      layout: "none",
      public: true,
      onlyAnonymous: true,
    },
  },
  {
    path: "/accept-invitation/:id",
    name: "AcceptInvitationToOrganization",
    props: true,
    component: () => import("../view/organizations/AcceptInviteToOrganizationView.vue"),
    meta: {
      layout: "default",
      public: false,
      onlyAnonymous: false,
    },
  },
  {
    // Not public: someone who is not signed in is sent to the sign in and comes back here
    path: "/accept-guest-access/:id",
    name: "AcceptGuestAccess",
    props: true,
    component: () => import("../view/organizations/AcceptGuestAccessView.vue"),
    meta: {
      layout: "none",
      public: false,
      onlyAnonymous: false,
    },
  },
  {
    // Withdrawal after the end, from any browser, while Challenge Mode is off too
    path: "/challenge/withdraw",
    name: "ChallengeWithdraw",
    component: () => import("../view/challenge/ChallengeWithdrawView.vue"),
    meta: {
      layout: "none",
      public: true,
    },
  },
  {
    // Not anonymous-only: a signed-in visitor is told that starting signs them out
    path: "/challenge/:slug",
    name: "ChallengeStart",
    props: true,
    component: () => import("../view/challenge/ChallengeStartView.vue"),
    meta: {
      layout: "none",
      public: true,
    },
  },
  ...AUTH_ROUTES,
  ...ORGANIZATION_ROUTES,
  ...MEDIA_ROUTES,
  ...PRESENTATION_ROUTES,
  ...ADMIN_ROUTES,
];

/** Only scroll to top on a real page change. A navigation that only changes
 * query params (drawer open/close, pagination cursor, move/edit bookkeeping)
 * keeps the current scroll position instead of jerking the viewport back up. */
export const scrollBehavior: RouterScrollBehavior = (to, from, savedPosition) => {
  if (savedPosition) return savedPosition;
  if (to.hash) {
    return { el: to.hash, behavior: "smooth", top: 150 };
  }
  if (to.path === from.path) {
    return false;
  }

  return { top: 0 };
};

export const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior,
});

router.beforeEach(async (to, from) => {
  const layoutStore = useLayoutStore();

  // avoid loading page when only query params changed
  if (to.path !== from.path) {
    layoutStore.isPageLoading = true;
  }

  const { data: session } = await authClient.getSession();
  const isSignedIn = session !== null;

  const authRedirect = resolveAuthRedirect(to, isSignedIn, window.location.origin);
  if (authRedirect) {
    return authRedirect;
  }

  const { organizations } = useOrganizationsStore();
  const indexStore = useIndexStore();
  const paramOrganizationId = to.params.organizationId;
  if (paramOrganizationId && paramOrganizationId !== indexStore.selectedOrganization) {
    const organization = organizations.find((o) => o.id === paramOrganizationId);
    if (!organization) {
      indexStore.selectOrganization(null);
      return "/organizations/create";
    }
    indexStore.selectOrganization(toRaw(organization).id);
  }

  // returning undefined continues the navigation
});

router.afterEach(async (to, from) => {
  const layoutStore = useLayoutStore();
  // avoid loading page when only query params changed
  if (to.path !== from.path) {
    layoutStore.isPageLoading = false;
  }
});
