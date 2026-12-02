FROM node:24-alpine
# Build context is the workspace root: install once, against the single root lockfile.
WORKDIR /repo
COPY package.json package-lock.json ./
COPY apps/server/package.json apps/server/
COPY packages/shared/package.json packages/shared/
RUN npm ci
COPY . .
RUN npm run build -w @area/server && chown -R node:node /repo
USER node
CMD ["node", "apps/server/dist/main.js"]
