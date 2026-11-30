# One image for the monorepo (reviewer-docker design D1). The same image runs the API
# (`node dist/main.js` in apps/api) or the backoffice (`next start` in apps/backoffice);
# docker-compose.yml picks the command. Neither needs pnpm at run time.

FROM node:22-alpine AS deps
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@9.15.9 --activate
# Manifests first, so the install layer is cached until a dependency changes.
# `.npmr[c]` copies an .npmrc when one exists and nothing otherwise.
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml .npmr[c] ./
COPY apps/api/package.json apps/api/
COPY apps/backoffice/package.json apps/backoffice/
COPY packages/core/package.json packages/core/
COPY packages/contracts/package.json packages/contracts/
RUN pnpm install --frozen-lockfile

FROM deps AS build
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm build

FROM node:22-alpine AS run
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
COPY --from=build --chown=node:node /app /app
USER node
