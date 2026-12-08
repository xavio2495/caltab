FROM node:24-slim
WORKDIR /app
COPY package.json ./
COPY src ./src
USER node
CMD ["node", "--dns-result-order=ipv4first", "src/server.ts"]
