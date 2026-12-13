# syntax=docker/dockerfile:1

# ---- build: compile the web bundle and the server bundle -------------------
FROM node:22-alpine AS build
WORKDIR /repo
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
RUN npm ci
COPY . .
RUN npm run build

# ---- native dependency: only better-sqlite3 stays external to the bundle ----
FROM node:22-alpine AS native
WORKDIR /native
RUN npm init -y >/dev/null && npm install --omit=dev --no-audit --no-fund better-sqlite3@12.11.1

# ---- runtime ----------------------------------------------------------------
FROM node:22-alpine
LABEL org.opencontainers.image.title="Family Planner Kiosk" \
      org.opencontainers.image.description="Self-hosted bilingual (AR/DE) family planner, habit tracker and reward system" \
      org.opencontainers.image.source="https://github.com/zalgorithm003/family-planner" \
      org.opencontainers.image.licenses="MIT"
RUN apk add --no-cache tini
ENV NODE_ENV=production PORT=3000 DATA_DIR=/data WEB_DIR=/app/web
WORKDIR /app
COPY --from=native /native/node_modules ./node_modules
COPY --from=build /repo/apps/server/dist/server.mjs /repo/apps/server/dist/migrate-legacy.mjs ./
COPY --from=build /repo/apps/web/dist ./web
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/api/health" >/dev/null || exit 1
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "server.mjs"]
