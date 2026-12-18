FROM node:26-trixie-slim AS base
RUN apt-get update \
  && apt-get upgrade --yes \
  && rm -rf /var/lib/apt/lists/* \
  && npm install --global pnpm@12.29.0

FROM base AS deps
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json tsconfig.json biome.json ./
COPY patches/ ./patches/
COPY packages/ ./packages/
COPY examples/ ./examples/
RUN pnpm install --frozen-lockfile

FROM base AS builder
WORKDIR /app
COPY --from=deps /app ./
RUN pnpm build

FROM base AS production
WORKDIR /app
COPY --from=builder /app ./
RUN pnpm --filter @reaatech/a2a-reference-example-hello-agent deploy --prod /app/runtime

FROM gcr.io/distroless/nodejs26-debian13:nonroot AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=production --chown=nonroot:nonroot /app/runtime /app

EXPOSE 3000
CMD ["/app/dist/index.js"]
