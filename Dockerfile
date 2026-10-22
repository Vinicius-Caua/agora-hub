FROM node:22-slim

ENV NODE_ENV=production \
    PORT=8787 \
    TZ=America/Sao_Paulo

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY . .
# garante leitura pelo usuário node mesmo se os arquivos do host vierem com modo 600
RUN chmod -R a+rX /app && mkdir -p /app/data && chown -R node:node /app/data

USER node
EXPOSE 8787
CMD ["node", "--disable-warning=ExperimentalWarning", "src/server.js"]
