FROM node:24-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    unzip ca-certificates \
    && rm -rf /var/lib/apt/lists/*

RUN corepack enable && corepack prepare pnpm@latest --activate

WORKDIR /app

COPY .npmrc package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

COPY . .

# Why: Prisma Client는 빌드 시 generate 필요
RUN npx prisma generate

ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

RUN pnpm build

EXPOSE 3000

CMD ["sh", "-c", "npx prisma migrate deploy && npx next start -p 3000 -H 0.0.0.0"]
