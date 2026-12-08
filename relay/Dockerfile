FROM node:24-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY src ./src
RUN mkdir data && chown node data
USER node
CMD ["node", "--dns-result-order=ipv4first", "src/server.ts"]
