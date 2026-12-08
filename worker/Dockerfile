FROM node:24-alpine
WORKDIR /app
COPY package.json ./
COPY src src
COPY template template
USER node
CMD ["node", "--dns-result-order=ipv4first", "src/main.ts"]
