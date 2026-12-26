# syntax=docker/dockerfile:1
# Two images: `backend` (api, worker, bot and cli are different arguments) and `web` (nginx with both web apps).

FROM node:24.24.0-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS node

# Only manifests are copied before the install, so a source change does not repeat it.
FROM node AS manifests
WORKDIR /workspace
ENV CI=true
COPY --parents package.json pnpm-lock.yaml pnpm-workspace.yaml apps/*/package.json libs/*/*/package.json tools/package.json ./
RUN npm install --global "$(node -p "require('./package.json').packageManager")"

# --trust-lockfile: CI has already checked the release age and provenance of every entry.
FROM manifests AS workspace
RUN --mount=type=cache,id=pnpm-store,target=/pnpm-store \
  pnpm install --frozen-lockfile --trust-lockfile --store-dir /pnpm-store
COPY tsconfig.*.json ./
COPY libs/common ./libs/common

FROM workspace AS backend-build
COPY libs/backend ./libs/backend
COPY apps/backend ./apps/backend
RUN pnpm --filter @app/backend run build

# Workspace libs are devDependencies of the backend: the bundle already contains them.
FROM manifests AS backend-dependencies
RUN --mount=type=cache,id=pnpm-store,target=/pnpm-store \
  pnpm install --frozen-lockfile --trust-lockfile --store-dir /pnpm-store --prod --filter @app/backend

FROM node AS backend
ENV NODE_ENV=production
# Nothing installs packages at run time, and the bundled package managers bring their own advisories.
RUN apk upgrade --no-cache \
  && rm -rf /usr/local/lib/node_modules /opt/yarn-* /usr/local/bin/npm /usr/local/bin/npx \
    /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg
# The same layout as the repository, because the links in node_modules are relative.
WORKDIR /app/apps/backend
COPY --from=backend-dependencies /workspace/node_modules /app/node_modules
COPY --from=backend-dependencies /workspace/apps/backend/node_modules ./node_modules
COPY apps/backend/package.json ./
COPY --from=backend-build /workspace/apps/backend/dist ./dist
USER 1000:1000
EXPOSE 3000
ENTRYPOINT ["node", "--enable-source-maps", "--import", "./dist/instrumentation.js"]
CMD ["dist/api.js"]

FROM workspace AS web-build
COPY tools/boot-script.ts ./tools/
COPY libs/frontend ./libs/frontend
COPY apps/web ./apps/web
COPY apps/admin ./apps/admin
# Source maps would publish the sources.
RUN pnpm --filter @app/web --filter @app/admin run build \
  && find apps/web/dist apps/admin/dist -name '*.map' -delete

FROM nginxinc/nginx-unprivileged:1.31.7-alpine-slim@sha256:a8cb0f33d51fa107c96fd2bd3a71aaf564ec131e9d2bdf8700944f0ed8b170d7 AS web
USER root
RUN apk upgrade --no-cache && rm -f /usr/share/nginx/html/*
USER 101:101
# The rendered config goes to /tmp, the only writable folder when the root file system is read-only.
ENV API_UPSTREAM=api:3000 NGINX_ENVSUBST_OUTPUT_DIR=/tmp NGINX_ENVSUBST_FILTER=API_UPSTREAM
COPY deploy/docker/nginx.conf.template /etc/nginx/templates/
COPY --from=web-build /workspace/apps/web/dist /usr/share/nginx/html
COPY --from=web-build /workspace/apps/admin/dist /usr/share/nginx/html/admin
EXPOSE 8080
CMD ["nginx", "-c", "/tmp/nginx.conf", "-g", "daemon off;"]
