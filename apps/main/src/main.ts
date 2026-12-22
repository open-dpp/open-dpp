import type { NextFunction, Request, Response } from "express";
import { writeFileSync } from "node:fs";
import process, { exit } from "node:process";
import type { NestExpressApplication } from "@nestjs/platform-express";
import {
  ConsoleLogger,
  Logger,
  RequestMethod,
  StandardSchemaValidationPipe,
  VersioningType,
} from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { EnvService } from "@open-dpp/env";
import {
  ConflictErrorFilter,
  ForbiddenExceptionFilter,
  NotFoundExceptionFilter,
  NotFoundInDatabaseExceptionFilter,
  ValueErrorFilter,
} from "@open-dpp/exception";
import * as bodyParser from "body-parser";
import { createProxyServer } from "http-proxy-3";
import { AppModule } from "./app.module";
import { applyBodySizeHandler } from "./body-handler";
import { LOG_LEVELS, logLevelsUpTo } from "./common/logging/log-levels";
import { correlationIdMiddleware } from "./common/middleware/correlation-id.middleware";
import { createLoggerMiddleware } from "./common/middleware/logger.middleware";
import { CustomDomainGate } from "./custom-domains/presentation/custom-domain.gate";
import { addSwaggerToApp, buildOpenApiDocumentation } from "./open-api-docs";
import { AllApiVersions, ApiVersionsDto, GS1_RESOLVER_PATH_PREFIX } from "@open-dpp/dto";

const EXPORT_API_DOC_FLAG = "--export-api-doc";
const DEFAULT_API_DOC_OUTPUT_PATH = "docs/api-docs.json";

const GS1_RESOLVER_ROUTE_REGEX = new RegExp(
  `^/${GS1_RESOLVER_PATH_PREFIX}/01/[^/]+(?:/10/[^/]+)?(?:/21/[^/]+)?/?$`,
);

function isPublicBackendRoute(pathOrUrl: string): boolean {
  const path = pathOrUrl.split("?")[0];
  return GS1_RESOLVER_ROUTE_REGEX.test(path);
}

async function bootstrap() {
  if (process.argv[2] && process.argv[2] === EXPORT_API_DOC_FLAG) {
    const outputPath = process.argv[3] ?? DEFAULT_API_DOC_OUTPUT_PATH;

    const apiDoc = buildOpenApiDocumentation();
    try {
      writeFileSync(outputPath, JSON.stringify(apiDoc), "utf-8");
    } catch (error) {
      console.error(error);
      exit(1);
    }
    exit(0);
  }

  // Determine log format from environment variable
  const logFormat = process.env.OPEN_DPP_LOG_FORMAT || "plain";
  const useJsonLogging = logFormat === "json";

  const consoleLogger = new ConsoleLogger({
    json: useJsonLogging,
    logLevels: LOG_LEVELS,
  });
  const proxiesToVite = process.env.NODE_ENV !== "production";
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
    logger: consoleLogger,
    // Two handlers for one method, path and version stop the start. A route that an earlier
    // one can answer as well (`/users/me` before `/users/:id`) is only logged.
    routeConflictPolicy: { duplicate: "error", shadow: "warn" },
    // The sockets proxied to Vite never end by themselves, so waiting for them would stall
    // every `nest start --watch` restart. Production lets the running requests finish.
    forceCloseConnections: proxiesToVite,
    // While the server waits for the running requests, a connection that is already open (a
    // reverse proxy keeps a pool of them) could go on sending new ones, and the wait would not
    // end. Such a request gets a 503 and its connection is closed.
    return503OnClosing: true,
  });
  // On SIGTERM (`docker stop`) and SIGINT: refuse new connections, wait for the HTTP server to
  // close, then run the `onApplicationShutdown` hooks, which close the MongoDB connection. Nest
  // would end by raising the signal again, which the kernel drops for PID 1 of a container (the
  // backend is PID 1, see the Dockerfile's CMD): the process would live on for as long as
  // anything keeps its event loop busy. So it exits by itself.
  app.enableShutdownHooks(["SIGTERM", "SIGINT"], { useProcessExit: true });

  const envService = app.get(EnvService);
  const logger = new Logger("Bootstrap");

  consoleLogger.setLogLevels(logLevelsUpTo(envService.get("OPEN_DPP_LOG_LEVEL")));

  app.set("trust proxy", envService.get("OPEN_DPP_TRUST_PROXY"));

  app.use(correlationIdMiddleware);
  app.use(createLoggerMiddleware(envService.get("OPEN_DPP_LOG_FORMAT")));

  // Before everything that answers requests: a custom domain only shows its organization's passports
  app.use(app.get(CustomDomainGate).middleware({ servesDevAssets: proxiesToVite }));

  if (!envService.get("OPEN_DPP_CLAMAV_URL")) {
    logger.warn("OPEN_DPP_CLAMAV_URL is not set — uploaded files are not virus-scanned");
  }

  // Proxy SPA routes in development before setting global prefix
  if (proxiesToVite) {
    logger.log("Proxy established for routes / except /api");

    const proxy = createProxyServer({
      target: "http://localhost:5173",
      changeOrigin: true,
      ws: true,
    });
    const httpServer = app.getHttpServer() as import("node:http").Server;

    proxy.on("error", (err, _req, _res) => {
      logger.error(`Proxy error: ${err.message}`);
    });

    app.use((req: Request, res: Response, next: NextFunction) => {
      if (!req.path.startsWith("/api") && !isPublicBackendRoute(req.path)) {
        proxy.web(req, res, { target: "http://localhost:5173" });
      } else {
        next();
      }
    });

    httpServer.on("upgrade", (req, socket, head) => {
      if (req.url && !req.url.startsWith("/api") && !isPublicBackendRoute(req.url)) {
        proxy.ws(req, socket, head, { target: "http://localhost:5173" });
      }
    });
  }

  app.use((req: Request, res: Response, next: NextFunction) => {
    if (
      req.url.startsWith("/api/") &&
      !req.url.startsWith("/api/swagger") &&
      !req.url.match(/^\/api\/v\d+(\/|$)/)
    ) {
      return res.redirect(308, req.url.replace(/^\/api/, `/api/v${ApiVersionsDto.v1}`));
    }
    next();
  });

  app.setGlobalPrefix("api", {
    exclude: [
      { path: `${GS1_RESOLVER_PATH_PREFIX}/01/:gtin`, method: RequestMethod.GET },
      { path: `${GS1_RESOLVER_PATH_PREFIX}/01/:gtin/10/:batch`, method: RequestMethod.GET },
      { path: `${GS1_RESOLVER_PATH_PREFIX}/01/:gtin/21/:serial`, method: RequestMethod.GET },
      {
        path: `${GS1_RESOLVER_PATH_PREFIX}/01/:gtin/10/:batch/21/:serial`,
        method: RequestMethod.GET,
      },
    ],
  });
  app.enableVersioning({
    type: VersioningType.URI,
    // header: "X-API-VERSION",
    defaultVersion: AllApiVersions,
  });
  app.enableCors({
    credentials: true,
    origin: "http://localhost:5173",
    methods: ["GET", "POST", "PATCH", "PUT", "DELETE"],
    // lets the client name a downloaded file after the server's suggestion
    exposedHeaders: ["Content-Disposition"],
  });
  app.useGlobalFilters(
    new NotFoundInDatabaseExceptionFilter(),
    new NotFoundExceptionFilter(),
    new ValueErrorFilter(),
    new ForbiddenExceptionFilter(),
    new ConflictErrorFilter(),
  );
  // Validates every `@Body`, `@Query` and `@Param` that carries a `{ schema }` and hands the
  // handler the schema's output. A spec that boots its own app has to register it as well.
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  applyBodySizeHandler(app);
  app.use("/media/upload-dpp-file/:upi", bodyParser.urlencoded({ limit: "50mb", extended: true }));

  if (envService.get("OPEN_DPP_BUILD_API_DOC")) {
    const doc = buildOpenApiDocumentation();
    addSwaggerToApp(app, doc);
  }
  const port = envService.get("OPEN_DPP_PORT");
  logger.log(`Application is running on: ${port}`);
  await app.listen(port);
}

bootstrap();
