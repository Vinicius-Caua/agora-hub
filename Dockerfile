FROM node:22-slim

ENV NODE_ENV=production \
    PORT=8787 \
    TZ=America/Sao_Paulo

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY . .
RUN mkdir -p /app/data && chown -R node:node /app/data

USER node
EXPOSE 8787
CMD ["node", "src/server.js"]
