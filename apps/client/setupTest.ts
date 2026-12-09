import * as ResizeObserverModule from "resize-observer-polyfill";
import { beforeAll, vi } from "vitest";

// Specs mount components without the ToastService plugin; specs that assert on toasts mock this themselves.
vi.mock("primevue/usetoast", () => ({ useToast: () => ({ add: vi.fn() }) }));

beforeAll(() => {
  (globalThis as any).ResizeObserver = ResizeObserverModule.default;
});
