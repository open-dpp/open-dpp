import process from "node:process";
import { inject } from "vitest";

/**
 * Points this spec file at the replica set `test/global-setup.ts` started. Env is read when
 * the application modules are imported, which happens after this file ran.
 */
process.env.OPEN_DPP_MONGODB_URI = inject("mongoUri");
