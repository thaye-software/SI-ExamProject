FROM node:24-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

ENV NPM_CONFIG_UPDATE_NOTIFIER=false

WORKDIR /app

COPY package.json package-lock.json prisma.config.ts tsconfig.json openapi.yaml ./
COPY database ./database

RUN npm ci

COPY src ./src

USER node
EXPOSE 3000

HEALTHCHECK --interval=5s --timeout=3s --start-period=30s --retries=8 \
    CMD node -e "fetch('http://127.0.0.1:' + (process.env.REST_PORT || 3000) + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["sh", "-c", "npx prisma migrate deploy && node --import tsx database/seed.ts --if-empty && exec node --import tsx src/server.ts"]

