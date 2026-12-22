import { loadRuntimeConfig, type RuntimeConfig } from "./lib/runtime-config.ts";

/** Loaded before any module that imports it runs. */
export const RUNTIME_CONFIG: RuntimeConfig = await loadRuntimeConfig({
  buildTimeApiUrl: import.meta.env.VITE_API_ROOT as string | undefined,
  origin: window.location.origin,
});
