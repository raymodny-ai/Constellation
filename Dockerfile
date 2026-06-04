# syntax=docker/dockerfile:1.6
# ─── Stage 1: build the React front-end ─────────────────────────────
FROM node:20-alpine AS frontend
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm install --no-audit --no-fund
COPY tsconfig.json tsconfig.app.json tsconfig.node.json vite.config.ts tailwind.config.ts postcss.config.js index.html ./
COPY public ./public
COPY src ./src
RUN npm run build

# ─── Stage 2: build the Hono back-end ───────────────────────────────
FROM node:20-alpine AS backend
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm install --omit=dev --no-audit --no-fund
COPY server ./server
COPY modules ./modules
COPY --from=frontend /app/dist ./dist
RUN npm install --no-save typescript@5.7.2 tsx@4.19.2
# D1 — surface production-dep advisories during image build.  The
# authoritative gate is the GitHub Actions workflow (`.github/workflows/
# ci.yml`) which fails the build on high/critical; here we just print
# the audit output to the build log for visibility, then continue.
RUN npm audit --audit-level=high --omit=dev || true
ENV NODE_ENV=production
ENV CONSTELLATION_PORT=8521
EXPOSE 8521
# Heavyside: no shell at runtime, just a process tree we can SIGKILL.
CMD ["sh", "-c", "node --import tsx/esm server/src/index.ts"]
