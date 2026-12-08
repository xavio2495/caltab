FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY src ./src
RUN npm run build

FROM litestream/litestream:0.3.13 AS litestream

FROM node:24-slim
# for litestream's connection to the bucket
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
COPY --from=litestream /usr/local/bin/litestream /usr/local/bin/litestream
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY src ./src
COPY --from=build /app/public ./public
COPY venue ./venue
# the pricer (a job, or a service with PRICER_SERVE=1) runs this from the same image, with the venue key mounted for it alone
COPY scripts/devnet-venue.ts ./scripts/
RUN mkdir data && chown node data
USER node
COPY entrypoint.sh ./
# a command, not an entrypoint, so the price job can still run node from this image
CMD ["sh", "entrypoint.sh"]
