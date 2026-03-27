FROM node:24-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    unzip ca-certificates \
    && rm -rf /var/lib/apt/lists/*

RUN corepack enable && corepack prepare pnpm@latest --activate

WORKDIR /app

COPY .npmrc package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

COPY prisma/ prisma/
COPY prisma.config.ts ./
RUN npx prisma generate

COPY src/ src/
COPY api/ api/

ENV NODE_ENV=production
ENV PORT=4000

EXPOSE 4000

CMD ["sh", "-c", "npx prisma migrate deploy && npx tsx api/server.ts"]
