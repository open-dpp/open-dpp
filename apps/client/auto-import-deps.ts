/**
 * The PrimeVue modules which `unplugin-vue-components` imports by itself, read from the
 * declarations it generates (`components.d.ts`).
 *
 * The plugin adds these imports while Vite transforms a file, so the dependency scan at the start
 * of the dev server does not see them. Without this list Vite finds them one page at a time: the
 * page stays blank while Vite bundles them and is then reloaded.
 */
export function autoImportedPrimeVueDeps(declarations: string): string[] {
  const modules = Array.from(
    declarations.matchAll(/import\(['"](primevue\/[^'"]+)['"]\)/g),
    (match) => match[1]!,
  );
  return [...new Set(modules)];
}
