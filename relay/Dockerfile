FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY src ./src
RUN npm run build

FROM node:24-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY src ./src
COPY --from=build /app/public ./public
COPY venue ./venue
# the price job runs this from the same image, with the venue key mounted for it alone
COPY scripts/devnet-venue.ts ./scripts/
RUN mkdir data && chown node data
USER node
CMD ["node", "--dns-result-order=ipv4first", "src/server.ts"]
