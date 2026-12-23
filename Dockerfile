# notchwork: Express API + Vite-built frontend in one container.
# Build stage: all tools (Vite, esbuild, TypeScript) build the frontend and
# bundle the server into one server.mjs.
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY vendor ./vendor
RUN npm ci
COPY . .
RUN npm run build

# Runtime stage: production dependencies only. No build tools, no dev
# dependencies, fewer packages that could carry a vulnerability.
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000
COPY package.json package-lock.json ./
COPY vendor ./vendor
# better-auth lists build and test tools (drizzle-kit, vitest) as optional peers,
# so the lockfile marks them dev-or-optional: omitting both keeps them out. The
# packages it needs at runtime are direct
# dependencies of this app.
RUN npm ci --omit=dev --omit=optional --omit=peer && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY --from=build /app/server.mjs ./server.mjs
COPY drizzle ./drizzle
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD wget -qO- http://127.0.0.1:3000/api/auth/ok || exit 1
CMD ["node", "server.mjs"]
