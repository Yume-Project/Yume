FROM node:24-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*

FROM base AS workspace
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/

FROM workspace AS build
RUN pnpm install --frozen-lockfile
COPY apps/api apps/api
COPY apps/web apps/web
COPY packages/shared packages/shared
RUN pnpm build

FROM workspace AS production-deps
RUN pnpm --filter api... install --prod --frozen-lockfile

# Azure serves the same application through Nginx; keep runtime as the default
# target so existing combined-container deployments continue to work.
FROM nginxinc/nginx-unprivileged:stable-alpine@sha256:f5116ed4606f3eb015dd4a8e28cb9b351476dc0ad4bc6e9f93b19cec130cdf03 AS nginx
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
COPY deploy/azure/nginx.conf /etc/nginx/nginx.conf
COPY deploy/azure/static-headers.conf deploy/azure/proxy.conf /etc/nginx/
USER 101:101
RUN nginx -t
ENTRYPOINT ["nginx"]
CMD ["-g", "daemon off;"]

FROM base AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000 \
    WEB_DIST_DIR=/app/apps/web/dist
COPY --from=production-deps /app /app
COPY --from=build /app/apps/api/dist apps/api/dist
COPY --from=build /app/apps/web/dist apps/web/dist
WORKDIR /app/apps/api
RUN mkdir uploads && chown node:node uploads
USER node
EXPOSE 3000
CMD ["node", "dist/index.js"]
