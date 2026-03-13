# Lightweight Debian-based image — no native build tools needed
FROM node:24-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    unzip curl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

RUN corepack enable && corepack prepare pnpm@latest --activate

WORKDIR /app

# Install dependencies (hoisted mode)
COPY .npmrc package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

# Copy source and build
COPY . .

ENV NODE_ENV=production
ENV PORT=8080
ENV HOSTNAME=0.0.0.0

RUN pnpm build

EXPOSE 8080

# Why: GCS에서 gzip 압축된 DB를 다운로드 후 서버 시작
CMD ["sh", "-c", "\
  DB_PATH=\"/tmp/aerofix.db\"; \
  if [ -n \"$GCS_BUCKET\" ] && [ ! -f \"$DB_PATH\" ]; then \
    echo \"[entrypoint] Downloading DB from GCS...\"; \
    curl -fsSL \"https://storage.googleapis.com/${GCS_BUCKET}/aerofix.db.gz\" | gunzip > \"$DB_PATH\" \
      || echo \"[entrypoint] Download failed, starting fresh.\"; \
  fi; \
  export AEROFIX_DB_PATH=\"$DB_PATH\"; \
  exec npx next start -p \"${PORT:-8080}\" -H 0.0.0.0 \
"]
