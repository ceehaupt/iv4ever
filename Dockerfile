# Game server with the browser part: one container, one port (HTTP + WebSocket at /ws), games in /data.
#   docker build --build-arg APP_VERSION=$(git rev-parse --short HEAD) -t iv4ever .
#   docker run -p 8080:8080 -v iv4ever-data:/data iv4ever

FROM node:26-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Version for browser and server (no .git in the build); stale tabs are asked to reload after an update.
ARG APP_VERSION=dev
ENV APP_VERSION=${APP_VERSION}
ARG VITE_SITE_URL=
ENV VITE_SITE_URL=${VITE_SITE_URL}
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
