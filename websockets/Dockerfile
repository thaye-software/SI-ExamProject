FROM node:24-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

ENV NPM_CONFIG_UPDATE_NOTIFIER=false

WORKDIR /app

COPY package.json package-lock.json prisma.config.ts tsconfig.json ./
COPY database ./database

RUN npm ci

COPY src ./src

USER node
EXPOSE 8081

HEALTHCHECK --interval=5s --timeout=3s --start-period=30s --retries=5 \
    CMD node -e "require('net').connect(process.env.WEBSOCKETS_PORT || 8081, '127.0.0.1').on('connect', () => process.exit(0)).on('error', () => process.exit(1))"

CMD ["sh", "-c", "npx prisma migrate deploy && node --import tsx database/seed.ts --if-empty && exec node --import tsx src/server.ts"]
