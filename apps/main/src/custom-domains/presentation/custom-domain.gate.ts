import type { NextFunction, Request, Response } from "express";
import type { CustomDomain } from "../domain/custom-domain";
import { HttpStatus, Injectable } from "@nestjs/common";
import { GS1_RESOLVER_PATH_PREFIX, PermalinkSchema } from "@open-dpp/dto";
import { EnvService } from "@open-dpp/env";
import { BrandingRepository } from "../../branding/infrastructure/branding.repository";
import { ORGANIZATION_ID_HEADER } from "../../identity/auth/presentation/decorators/organization-id.decorator";
import { PermalinkApplicationService } from "../../permalink/application/services/permalink.application.service";
import { CustomDomainService } from "../application/services/custom-domain.service";
import { CUSTOM_DOMAIN_PROBE_PATH } from "../infrastructure/custom-domain-probe";
import { setCustomDomainOf } from "./request-custom-domain";

const API = "/api(?:/v\\d+)?";

const PATHS = {
  permalinkApi: new RegExp(`^${API}/p/([^/]+)(?:/.*)?$`),
  permalinkMediaApi: new RegExp(`^${API}/media/permalink/([^/]+)/.+$`),
  organizationLogoApi: new RegExp(`^${API}/branding/logo/([^/]+)$`),
  // Not bound to an organization
  instanceApi: new RegExp(
    `^${API}/(?:branding/instance|branding/instance/logo|instance-settings/public)$`,
  ),
  pageViewsApi: new RegExp(`^${API}/passport-metrics/page-views$`),
  gs1Resolver: new RegExp(`^/${GS1_RESOLVER_PATH_PREFIX}/01/`),
  assets: /^\/assets\//,
  // What the client loads from the Vite dev server
  devAssets: /^\/(?:src|node_modules|packages|@[\w-]+)\//,
  viewOnInstance: /^\/p\/([^/]+)(\/chat)?\/?$/,
  view: /^\/([^/]+)(?:\/chat)?\/?$/,
} as const;

const CLIENT_START_PAGE = "/index.html";

const READ_METHODS = ["GET", "HEAD"];

// Whatever identifies the caller. Visitors of a custom domain are always anonymous.
const CREDENTIAL_HEADERS = ["cookie", "authorization", "x-api-key", ORGANIZATION_ID_HEADER];

/**
 * Decides what a custom domain serves: the presentation view with what it needs, and only for
 * passports of the organization the domain belongs to. Everything else is a 404 there, whichever
 * controller or static file would answer it. Requests to the instance itself pass unchanged.
 *
 * It has to run before anything that answers requests, so `main.ts` registers it as the first
 * middleware after the logging. The chat does not come by here, because socket.io takes its
 * requests before Express; `ChatGateway` does the same check itself.
 *
 * It lists what is allowed. A new endpoint the presentation view needs has to be added here.
 */
@Injectable()
export class CustomDomainGate {
  constructor(
    private readonly customDomainService: CustomDomainService,
    private readonly permalinkApplicationService: PermalinkApplicationService,
    private readonly brandingRepository: BrandingRepository,
    private readonly envService: EnvService,
  ) {}

  /** @param options.servesDevAssets whether the client comes from the Vite dev server */
  middleware(options: { servesDevAssets: boolean }) {
    return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      const domain = await this.customDomainService.findByRequestHostname(req.hostname);
      if (!domain) {
        next();
        return;
      }
      if (!this.customDomainService.isEnabled() || domain.isReleased()) {
        notFound(res);
        return;
      }
      if (req.path === CUSTOM_DOMAIN_PROBE_PATH) {
        res.set("Cache-Control", "no-store").type("text/plain").send(domain.id);
        return;
      }
      if (!domain.isActive()) {
        notFound(res);
        return;
      }
      for (const header of CREDENTIAL_HEADERS) {
        delete req.headers[header];
      }
      setCustomDomainOf(req, domain);
      await this.serve(domain, req, res, next, options.servesDevAssets);
    };
  }

  private async serve(
    domain: CustomDomain,
    req: Request,
    res: Response,
    next: NextFunction,
    servesDevAssets: boolean,
  ): Promise<void> {
    const isRead = READ_METHODS.includes(req.method);
    const view = PATHS.view.exec(req.path);
    // First, because a permalink can have a slug like "api" from before these were reserved
    if (isRead && view && isPermalinkParam(view[1])) {
      serveClient(req, next);
      return;
    }
    if (await this.isAllowedRequest(domain, req, servesDevAssets)) {
      next();
      return;
    }
    if (!isRead || /^\/(?:api|gs1)(?:\/|$)/i.test(req.path)) {
      notFound(res);
      return;
    }
    if (req.path === "/config.json") {
      res.set("Cache-Control", "no-store").json({
        API_URL: `${new URL(this.envService.get("OPEN_DPP_URL")).origin}/api`,
        CUSTOM_DOMAIN: domain.hostname,
      });
      return;
    }
    const viewOnInstance = PATHS.viewOnInstance.exec(req.path);
    if (viewOnInstance && isPermalinkParam(viewOnInstance[1])) {
      const [, permalink, chat = ""] = viewOnInstance;
      res.redirect(HttpStatus.FOUND, `/${permalink}${chat}${queryOf(req)}`);
      return;
    }
    res.status(HttpStatus.NOT_FOUND);
    serveClient(req, next);
  }

  /** Whether the request may go on to the route or file it asks for. */
  private async isAllowedRequest(
    domain: CustomDomain,
    req: Request,
    servesDevAssets: boolean,
  ): Promise<boolean> {
    const { path } = req;
    if (req.method === "POST") {
      // The controller compares the organizations, because the permalink is in the body
      return PATHS.pageViewsApi.test(path);
    }
    if (!READ_METHODS.includes(req.method)) {
      return false;
    }
    const permalink = PATHS.permalinkApi.exec(path) ?? PATHS.permalinkMediaApi.exec(path);
    if (permalink) {
      return await this.belongsToOrganization(permalink[1], domain.organizationId);
    }
    const logo = PATHS.organizationLogoApi.exec(path);
    if (logo) {
      return await this.brandingRepository.isOrganizationLogo(logo[1], domain.organizationId);
    }
    return (
      PATHS.instanceApi.test(path) ||
      // The controller compares the organizations, because it finds the passport by its GS1 key
      PATHS.gs1Resolver.test(path) ||
      PATHS.assets.test(path) ||
      (servesDevAssets && PATHS.devAssets.test(path))
    );
  }

  private async belongsToOrganization(
    permalinkParam: string,
    organizationId: string,
  ): Promise<boolean> {
    return (
      isPermalinkParam(permalinkParam) &&
      (await this.permalinkApplicationService.findOrganizationId(permalinkParam)) === organizationId
    );
  }
}

/**
 * Every page is the client, which shows the passport or that there is none. Asking for its start
 * page, and not for the path of the request, means no other route can answer. It is asked for by
 * name, because the static files answer "/" with a redirect that adds a slash to the path.
 */
function serveClient(req: Request, next: NextFunction): void {
  req.url = CLIENT_START_PAGE;
  next();
}

/** Ids and slugs consist of characters that are never encoded in a path, so none is decoded. */
function isPermalinkParam(value: string): boolean {
  return PermalinkSchema.safeParse(value).success;
}

function queryOf(req: Request): string {
  const start = req.originalUrl.indexOf("?");
  return start === -1 ? "" : req.originalUrl.slice(start);
}

function notFound(res: Response): void {
  res.status(HttpStatus.NOT_FOUND).json({ statusCode: HttpStatus.NOT_FOUND, message: "Not Found" });
}
