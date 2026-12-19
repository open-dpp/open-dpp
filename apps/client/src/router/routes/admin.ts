import type { RouteLocationNormalizedGeneric, RouteRecordRaw } from "vue-router";
import { localizedBreadcrumb } from "../../lib/breadcrumbs.ts";
import { useLayoutStore } from "../../stores/layout";

export const ADMIN_BASE: RouteRecordRaw = {
  path: "",
  name: "Administration",
  component: () => import("../../view/admin/OrganizationsAdminView.vue"),
  beforeEnter: (to: RouteLocationNormalizedGeneric) => {
    const layoutStore = useLayoutStore();
    layoutStore.breadcrumbs = adminListBreadCrumbs(to);
  },
};

function adminListBreadCrumbs(to: RouteLocationNormalizedGeneric) {
  return [
    {
      name: localizedBreadcrumb("organizations.organizations"),
      route: ADMIN_BASE,
      params: to.params,
    },
  ];
}

export const ADMIN_ORGANIZATIONS: RouteRecordRaw = {
  path: "organizations",
  name: "AdminOrganizationsListView",
  component: () => import("../../view/admin/OrganizationsAdminView.vue"),
  beforeEnter: (to: RouteLocationNormalizedGeneric) => {
    const layoutStore = useLayoutStore();
    layoutStore.breadcrumbs = adminListBreadCrumbs(to);
  },
};

export const ADMIN_USERS: RouteRecordRaw = {
  path: "users",
  name: "AdminUsersListView",
  component: () => import("../../view/admin/UsersAdminView.vue"),
  beforeEnter: (to: RouteLocationNormalizedGeneric) => {
    const layoutStore = useLayoutStore();
    layoutStore.breadcrumbs = adminListBreadCrumbs(to);
  },
};

export const ADMIN_SETTINGS: RouteRecordRaw = {
  path: "settings",
  name: "AdminSettingsView",
  component: () => import("../../view/admin/SettingsAdminView.vue"),
  beforeEnter: (to: RouteLocationNormalizedGeneric) => {
    const layoutStore = useLayoutStore();
    layoutStore.breadcrumbs = adminListBreadCrumbs(to);
  },
};

export const ADMIN_CHALLENGE_MODE: RouteRecordRaw = {
  path: "challenge-mode",
  name: "AdminChallengeModeView",
  component: () => import("../../view/admin/ChallengeModeAdminView.vue"),
  beforeEnter: (to: RouteLocationNormalizedGeneric) => {
    const layoutStore = useLayoutStore();
    layoutStore.breadcrumbs = adminListBreadCrumbs(to);
  },
};

// PROTOTYPE (wayfinder #1429): the Replay view variants, development builds only
const REPLAY_PROTOTYPE_ROUTES: RouteRecordRaw[] = import.meta.env.DEV
  ? [
      {
        path: "replays",
        name: "ReplaysPrototype",
        component: () => import("../../view/admin/prototype/ReplaysPrototype.vue"),
      },
      {
        path: "replays/codes",
        name: "ReplayCodesPrototype",
        component: () => import("../../view/admin/prototype/ReplaysPrototype.vue"),
      },
      {
        path: "replays/:sessionId",
        name: "ReplayPrototype",
        component: () => import("../../view/admin/prototype/ReplaysPrototype.vue"),
      },
    ]
  : [];

export const ADMIN_PARENT: RouteRecordRaw = {
  path: "/admin",
  children: [
    ADMIN_BASE,
    ADMIN_ORGANIZATIONS,
    ADMIN_USERS,
    ADMIN_SETTINGS,
    ADMIN_CHALLENGE_MODE,
    ...REPLAY_PROTOTYPE_ROUTES,
  ],
};

export const ADMIN_ROUTES = [ADMIN_PARENT];
