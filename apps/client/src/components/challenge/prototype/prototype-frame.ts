// PROTOTYPE (wayfinder #1420). Which of the app's frames the panel sits in: the back office
// (sidebar and top bar), the sign-in pages (no chrome) or the public passport view (Menubar).
import { computed } from "vue";
import { useRoute } from "vue-router";

export type PrototypeFrame = "back-office" | "auth" | "passport";

export function usePrototypeFrame() {
  const route = useRoute();
  return computed<PrototypeFrame>(() => {
    if (route.meta.layout === "presentation") return "passport";
    if (route.meta.layout === "none") return "auth";
    return "back-office";
  });
}
