# The web app served by nginx, which also proxies /api/ to the api service.
# Build from the repo root:
#   docker build -f apps/web/Dockerfile .
# glibc, not Alpine: the lockfile records only the glibc build of lightningcss (Vite).
FROM node:24-slim AS build
WORKDIR /repo
COPY package.json package-lock.json tsconfig.base.json ./
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN npm ci --workspace @area/web --include-workspace-root
COPY packages/shared packages/shared
COPY apps/web apps/web
RUN npm run build --workspace @area/web

FROM nginx:1.29-alpine
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /repo/apps/web/dist /usr/share/nginx/html
EXPOSE 8081
