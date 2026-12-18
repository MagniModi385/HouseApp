# The web app, built, inside Caddy. Build from the repository root:
#   docker build -f infra/app-box/web.Dockerfile -t houseapp-web .
FROM node:24-alpine AS build
WORKDIR /app
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend ./
RUN npm run build

FROM caddy:2-alpine
COPY infra/app-box/Caddyfile infra/app-box/tls-auto.caddy infra/app-box/tls-internal.caddy /etc/caddy/
COPY --from=build /app/dist /srv
