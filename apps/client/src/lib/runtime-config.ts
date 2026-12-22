import { z } from "zod";

const CONFIG_PATH = "/config.json";

const ConfigFileSchema = z.object({
  API_URL: z.string().optional(),
  /** Only there when the page comes from a custom domain. */
  CUSTOM_DOMAIN: z.string().optional(),
});

export interface RuntimeConfig {
  apiUrl: string;
  /**
   * Set when the page is on the custom domain of an organization, which shows the organization's
   * passports and nothing else. The rest of the application is at `instanceUrl`.
   */
  customDomain: { instanceUrl: string } | null;
}

interface RuntimeConfigSource {
  /** Known at build time only in development. */
  buildTimeApiUrl: string | undefined;
  /** The origin of the page. */
  origin: string;
}

/** Finds out where the API is, and whether the page is on a custom domain. */
export async function loadRuntimeConfig({
  buildTimeApiUrl,
  origin,
}: RuntimeConfigSource): Promise<RuntimeConfig> {
  if (buildTimeApiUrl && originOf(buildTimeApiUrl) === origin) {
    return { apiUrl: buildTimeApiUrl, customDomain: null };
  }
  try {
    const response = await fetch(CONFIG_PATH);
    const config = ConfigFileSchema.parse(await response.json());
    if (config.CUSTOM_DOMAIN && config.API_URL) {
      return {
        // The domain has an API of its own, which answers only for the organization's passports
        apiUrl: `${origin}/api`,
        customDomain: { instanceUrl: new URL(config.API_URL).origin },
      };
    }
    return { apiUrl: buildTimeApiUrl || config.API_URL || "", customDomain: null };
  } catch (error) {
    if (!buildTimeApiUrl) {
      console.error("Failed to fetch runtime configuration:", error);
    }
    // The Vite dev server has no such file, but there the address of the API is known
    return { apiUrl: buildTimeApiUrl ?? "", customDomain: null };
  }
}

function originOf(url: string): string | undefined {
  return URL.canParse(url) ? new URL(url).origin : undefined;
}
