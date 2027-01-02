import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { autoImportedPrimeVueDeps } from "./auto-import-deps.ts";

describe("autoImportedPrimeVueDeps", () => {
  it("lists every PrimeVue module once and leaves out the components of the app", () => {
    const declarations = `
      declare module 'vue' {
        export interface GlobalComponents {
          AasEditor: typeof import('./src/components/AasEditor.vue')['default']
          Menubar: typeof import('primevue/menubar')['default']
          RouterLink: typeof import('vue-router')['RouterLink']
        }
        export interface GlobalDirectives {
          vTooltip: typeof import('primevue/tooltip')['default']
        }
      }
      declare global {
        const Menubar: typeof import('primevue/menubar')['default']
      }
    `;

    expect(autoImportedPrimeVueDeps(declarations)).toEqual([
      "primevue/menubar",
      "primevue/tooltip",
    ]);
  });

  // Fails when the generated file changes its format, which would silently turn the list off
  it("finds the components in the generated declarations of this app", () => {
    const declarations = readFileSync(path.resolve(__dirname, "components.d.ts"), "utf8");

    expect(autoImportedPrimeVueDeps(declarations)).toContain("primevue/menubar");
  });
});
