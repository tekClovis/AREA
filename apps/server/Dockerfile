# One image for api and worker. Build from the repo root:
#   docker build -f apps/server/Dockerfile .
FROM node:24-alpine AS build
WORKDIR /repo
COPY package.json package-lock.json tsconfig.base.json ./
COPY apps/server/package.json apps/server/
COPY packages/shared/package.json packages/shared/
RUN npm ci --workspace @area/server --include-workspace-root
COPY apps/server apps/server
RUN npm run build --workspace @area/server

FROM node:24-alpine
ENV NODE_ENV=production
WORKDIR /repo
COPY package.json package-lock.json ./
COPY apps/server/package.json apps/server/
COPY packages/shared/package.json packages/shared/
# npm is only needed to install: remove it so its bundled packages are not shipped.
RUN npm ci --omit=dev --workspace @area/server \
 && npm cache clean --force \
 && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx
COPY --from=build /repo/apps/server/dist apps/server/dist
COPY --from=build /repo/apps/server/drizzle apps/server/drizzle
WORKDIR /repo/apps/server
USER node
EXPOSE 8080
CMD ["node", "dist/main.js"]
