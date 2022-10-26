FROM node:16-alpine

WORKDIR /app

COPY package.json tsconfig.json tsconfig.server.json next.config.js ./
RUN npm install --no-package-lock

COPY src ./src
COPY scripts ./scripts

RUN npm run build

EXPOSE 4100 3000

CMD ["node", "dist/src/server/index.js"]
