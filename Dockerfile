# Imagen Debian (glibc): el motor nativo de DuckDB no está pensado para Alpine (musl).
FROM node:20-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build

FROM node:20-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
# Certificados necesarios para descargar los datos de Overture por HTTPS.
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
# Carpeta de los datos, escribible por el usuario sin privilegios.
RUN mkdir -p data && chown node:node data
USER node
# Los datos de Madrid y los nacionales van dentro de la imagen, para desplegar sin disco persistente.
# Overture solo conserva las versiones de los últimos 60 días: si la de por defecto ha caducado, la
# construcción falla y hay que indicar una vigente con --build-arg OVERTURE_RELEASE=AAAA-MM-DD.N.
ARG OVERTURE_RELEASE
# La extensión httpfs de DuckDB solo hace falta para descargar.
RUN node dist/cli/download-data.js madrid \
  && node dist/cli/download-data.js espana \
  && rm -rf /home/node/.duckdb
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"
CMD ["node", "dist/server.js"]
