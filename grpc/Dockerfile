FROM node:24-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

ENV NPM_CONFIG_UPDATE_NOTIFIER=false

WORKDIR /app

COPY package.json package-lock.json buf.yaml buf.gen.yaml prisma.config.ts prisma.warehouse.config.ts tsconfig.json ./
COPY proto ./proto
COPY database ./database
COPY etl ./etl

RUN npm ci

COPY src ./src

USER node
EXPOSE 50051

HEALTHCHECK --interval=5s --timeout=3s --start-period=30s --retries=5 \
    CMD node -e "require('net').connect(process.env.GRPC_PORT || 50051, '127.0.0.1').on('connect', () => process.exit(0)).on('error', () => process.exit(1))"

CMD ["sh", "-c", "node --import tsx database/setupShards.ts && npx prisma migrate deploy --config prisma.warehouse.config.ts && node --import tsx database/seed.ts --if-empty && exec node --import tsx src/server.ts"]
