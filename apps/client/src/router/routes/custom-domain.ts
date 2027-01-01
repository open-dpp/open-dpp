import type { RouteRecordRaw } from "vue-router";
import {
  PRESENTATION_404,
  PRESENTATION_VIEW,
  PRESENTATION_VIEW_CHAT,
} from "./presentation/presentation";

/**
 * All routes on the custom domain of an organization: the presentation view, at the root instead of
 * under `/p`. The names are the same as on the instance, so navigate to these routes by name.
 */
export const CUSTOM_DOMAIN_ROUTES: RouteRecordRaw[] = [
  { ...PRESENTATION_VIEW, path: "/:permalink" },
  { ...PRESENTATION_VIEW_CHAT, path: "/:permalink/chat" },
  { ...PRESENTATION_404, path: "/:path(.*)*" },
];
