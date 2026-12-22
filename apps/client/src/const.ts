import { RUNTIME_CONFIG } from "./runtime-config.ts";

export const API_URL = RUNTIME_CONFIG.apiUrl;
export const MARKETPLACE_URL = API_URL; // import.meta.env.VITE_MARKETPLACE_ROOT;
export const VIEW_ROOT_URL = API_URL.replace("/api", ""); // import.meta.env.VITE_VIEW_ROOT_URL;
export const MEDIA_SERVICE_URL = API_URL; // import.meta.env.VITE_MEDIA_SERVICE_ROOT;
export const AGENT_SERVER_URL = API_URL;
export const ANALYTICS_URL = API_URL;

export const AGENT_WEBSOCKET_URL = (() => {
  try {
    return new URL(API_URL, typeof window !== "undefined" ? window.location.origin : undefined)
      .origin;
  } catch {
    return API_URL;
  }
})();
// local storage keys
const LOCAL_STORAGE_PREFIX = "open-dpp-local";
export const LAST_SELECTED_ORGANIZATION_ID_KEY = `${LOCAL_STORAGE_PREFIX}-last-selected-organization-id`;
export const LAST_SELECTED_LANGUAGE = `${LOCAL_STORAGE_PREFIX}-last-language`;
// session storage keys
export const USER_DELETED_NOTICE_KEY = "open-dpp-session-user-deleted-notice";

export const AI_INTEGRATION_ID = "ai-integration";
