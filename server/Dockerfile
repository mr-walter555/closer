# Closer API server.
#   docker build -t closer-server server
#   docker run --env-file server/.env.production -p 4000:4000 closer-server

# Stage 1: production dependencies only (no ESLint, Prettier or the test MongoDB).
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Stage 2: the runtime image, with just the app code and its dependencies.
FROM node:22-alpine
ENV NODE_ENV=production \
    PORT=4000
WORKDIR /app
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node package.json ./
COPY --chown=node:node src ./src

# Don't run as root.
USER node
EXPOSE 4000

# Liveness: the process is up. Load balancers should use /ready (also checks MongoDB).
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/health" > /dev/null || exit 1

# Node runs directly (not through npm), so it receives SIGTERM and shuts down gracefully.
CMD ["node", "src/index.js"]
