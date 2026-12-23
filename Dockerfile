# Stage 1: Build client & server
FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json ./
COPY shared/ ./shared/
COPY client/package.json ./client/
COPY server/package.json ./server/

RUN npm install --prefix client && npm install --prefix server

COPY client/ ./client/
COPY server/ ./server/

RUN npm run build:client && npm run build:server

# Stage 2: Production runtime (single container serving SPA + Express + Socket.IO)
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=8080
ENV HOST=0.0.0.0

COPY shared/package.json ./shared/
COPY server/package.json ./server/
RUN npm install --prefix server --omit=dev

COPY --from=builder /app/client/dist ./client/dist
COPY --from=builder /app/server/dist ./server/dist
COPY --from=builder /app/server/src/db/schema.sql ./server/dist/server/src/db/schema.sql

RUN mkdir -p /app/data
VOLUME ["/app/data"]

EXPOSE 8080
CMD ["node", "server/dist/server/src/index.js"]
