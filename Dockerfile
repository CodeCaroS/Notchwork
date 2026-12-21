# notchwork: Express API + Vite-built frontend in one container.
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY vendor ./vendor
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000
COPY package.json package-lock.json ./
COPY vendor ./vendor
# tsx (a dev dependency) runs the TypeScript server, so all dependencies stay installed.
RUN npm ci --include=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY server.ts tsconfig.json vite.config.ts ./
COPY src ./src
COPY drizzle ./drizzle
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD wget -qO- http://127.0.0.1:3000/api/auth/ok || exit 1
CMD ["node_modules/.bin/tsx", "server.ts"]
