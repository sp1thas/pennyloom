# syntax=docker/dockerfile:1
#
# Pennyloom container image: multi-stage, non-root, works with a read-only root filesystem.
# Writable paths at runtime: the TXN_HOME volume (/data) plus tmpfs mounts for /tmp and
# /app/.next/cache (see docker-compose.yml). Build with `docker build -t pennyloom .`.

# Both stages use Node 24 (Active LTS) on Debian bookworm slim, pinned by multi-arch index digest
# (Dependabot bumps it). Keep the two FROM lines identical.

# ---- build: dependencies, native better-sqlite3, Next standalone output ----
FROM node:26-bookworm-slim@sha256:4a5807762790d6e489c993634938788d597859e636be4c5219f4f3690119ba2f AS build
WORKDIR /src

# Toolchain for node-gyp. Only in this stage; the runtime image has no compiler.
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ \
 && rm -rf /var/lib/apt/lists/*

ENV NEXT_TELEMETRY_DISABLED=1 \
    npm_config_fund=false \
    npm_config_audit=false

COPY package.json package-lock.json ./
RUN npm ci

# better-sqlite3 ships prebuilt binaries; compile it from the bundled source against this image's
# Node headers and glibc instead (node-gyp bundled with npm, no download), keep only the addon,
# and drop the prebuilds so the binary built here is the only one that can be loaded.
RUN cd node_modules/better-sqlite3 \
 && node /usr/local/lib/node_modules/npm/node_modules/node-gyp/bin/node-gyp.js rebuild \
      --release --force_build=1 --nodedir=/usr/local \
 && find build -mindepth 1 ! -path build/Release ! -path build/Release/better_sqlite3.node -delete \
 && rm -rf prebuilds \
 && node -e "const D=require('better-sqlite3'); new D(':memory:').prepare('select 1').get(); console.log('better-sqlite3 native build OK')"

COPY . .
RUN PENNYLOOM_STANDALONE=1 npm run build \
 # The standalone trace may or may not pick up the compiled addon: always ship the package built above.
 && rm -rf .next/standalone/node_modules/better-sqlite3 \
 && cp -R node_modules/better-sqlite3 .next/standalone/node_modules/better-sqlite3 \
 && rm -rf .next/standalone/node_modules/better-sqlite3/deps .next/standalone/node_modules/better-sqlite3/src \
 && mkdir -p .next/standalone/.next .next/standalone/fixtures \
 && cp -R .next/static .next/standalone/.next/static \
 && cp -R fixtures/statements .next/standalone/fixtures/statements

# ---- runtime ----
FROM node:26-bookworm-slim@sha256:4a5807762790d6e489c993634938788d597859e636be4c5219f4f3690119ba2f AS runtime

LABEL org.opencontainers.image.title="Pennyloom" \
      org.opencontainers.image.description="Local-first bank statement categoriser (CSV/XLSX in, one categorised CSV out)" \
      org.opencontainers.image.source="https://github.com/sp1thas/pennyloom" \
      org.opencontainers.image.licenses="AGPL-3.0-only"

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000 \
    TXN_HOME=/data

WORKDIR /app

# App files belong to root and are not writable by the app user, even without --read-only.
COPY --from=build --chown=root:root /src/.next/standalone ./

# The data directory is the only place the app writes; owned by the unprivileged `node` user (uid 1000).
RUN mkdir -p /data /app/.next/cache \
 && chown node:node /data /app/.next/cache \
 && chmod 700 /data

VOLUME ["/data"]
USER node
EXPOSE 3000

# No curl in the slim image: Node's fetch hits the unauthenticated, detail-free health endpoint.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]

CMD ["node", "server.js"]
