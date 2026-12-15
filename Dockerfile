FROM node:26.13.1-slim AS build

ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME/bin:$PATH"

RUN npm install --global pnpm@latest-11

RUN pnpm install -g rimraf

WORKDIR /build

COPY --chown=node:node package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY --chown=node:node apps/main/package.json apps/main/
COPY --chown=node:node apps/client/package.json apps/client/
COPY --chown=node:node packages/dto/package.json packages/dto/
COPY --chown=node:node packages/api-client/package.json packages/api-client/
COPY --chown=node:node packages/env/package.json packages/env/
COPY --chown=node:node packages/exception/package.json packages/exception/
COPY --chown=node:node packages/permission/package.json packages/permission/
COPY --chown=node:node packages/testing/package.json packages/testing/

RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile

COPY --chown=node:node . .

RUN pnpm build

RUN pnpm deploy --filter=@open-dpp/main --prod ./prod/main

FROM node:26.13.1-slim AS production

# Left empty on purpose: an unset APP_VERSION makes the backend fall back to the
# version of the package.json copied in below, instead of pinning a placeholder.
ARG APP_VERSION=""

ENV NODE_ENV=production
ENV APP_VERSION=${APP_VERSION}
ENV OPEN_DPP_BACKEND_MAIN=/app/dist/main.js
ENV OPEN_DPP_FRONTEND_ROOT=/app/dist/client/dist
# The Rspack bundle ships dist/main.js.map; map stack traces back to src/**/*.ts.
ENV NODE_OPTIONS=--enable-source-maps

COPY --chown=node:node --from=build /build/prod/main/dist /app/dist
# Source of the reported application version when APP_VERSION is not passed in.
COPY --chown=node:node --from=build /build/prod/main/package.json /app/package.json
COPY --chown=node:node /apps/main/public /app/public
COPY --chown=node:node --from=build /build/prod/main/node_modules /app/node_modules
COPY --chown=node:node --from=build /build/apps/client/dist /app/dist/client/dist
COPY --chown=node:node /docker/startup.sh /startup.sh

RUN chmod +x /startup.sh

# Drop root; startup.sh writes config.json into the node-owned OPEN_DPP_FRONTEND_ROOT.
USER node

EXPOSE 3000

# Start the server using the production build. No `sh -c` in front: that shell would stay
# PID 1 and keep the SIGTERM of `docker stop` to itself, so the backend could never shut down
# cleanly. startup.sh ends in `exec node`, which makes the backend PID 1.
CMD ["/startup.sh"]