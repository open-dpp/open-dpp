import type { Directive } from "vue";

/** Keeps a tooltip's text on its element, where PrimeVue would show it on hover. */
export const tooltipStub: Directive<HTMLElement, string | undefined> = {
  mounted: (element, binding) => element.setAttribute("data-tooltip", binding.value ?? ""),
  updated: (element, binding) => element.setAttribute("data-tooltip", binding.value ?? ""),
};

/** PrimeVue's Select listens to the orientation, which jsdom cannot tell. */
export function stubMatchMedia(): void {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
  });
}
