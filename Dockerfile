# Spielserver mit Browser-Teil: ein Container, ein Port (HTTP + WebSocket unter /ws), Spiele unter /data.
#   docker build --build-arg APP_VERSION=$(git rev-parse --short HEAD) -t iv4ever .
#   docker run -p 8080:8080 -v iv4ever-data:/data iv4ever

FROM node:26-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Version für Browser und Server (ohne .git im Build); stale Tabs werden nach einem Update zum Neuladen aufgefordert.
ARG APP_VERSION=dev
ENV APP_VERSION=${APP_VERSION}
RUN npm run build

FROM node:26-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=8080 DATA_DIR=/data STATIC_DIR=/app/dist
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY --from=build /app/dist-server ./dist-server
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s CMD wget -qO- http://localhost:8080/healthz || exit 1
CMD ["node", "dist-server/server.mjs"]
