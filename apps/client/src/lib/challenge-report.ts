import type { CarrierExportFormatType } from "@open-dpp/dto";
import { isAxiosError } from "axios";
import { HTTPCode } from "../stores/http-codes.ts";
import apiClient from "./api-client.ts";

/**
 * How the backend refuses a report with no running Challenge Session behind it: none in this
 * browser, Challenge Mode off, or the session has ended. For everyone else that is the usual case.
 */
const NO_RUNNING_SESSION_STATUSES: readonly number[] = [
  HTTPCode.FORBIDDEN,
  HTTPCode.NOT_FOUND,
  HTTPCode.CONFLICT,
];

/**
 * Tells a Challenge Session running in this browser that a Carrier Export was downloaded, which
 * only the browser can tell apart from showing the Data Carrier. Nothing waits for it, and a
 * failure never reaches the user: the download is all that matters to them.
 */
export function reportCarrierExportDownload(permalinkId: string, format: CarrierExportFormatType) {
  // Started in a promise, so not even a synchronous throw reaches the caller
  Promise.resolve()
    .then(() =>
      apiClient.dpp.challengeMode.report({ kind: "data-carrier-downloaded", permalinkId, format }),
    )
    .catch((error: unknown) => {
      const status = isAxiosError(error) ? error.response?.status : undefined;
      if (status === undefined || !NO_RUNNING_SESSION_STATUSES.includes(status)) {
        console.warn("Could not report the Carrier Export download", error);
      }
    });
}
