# Container `ia`: HTTP mínimo que chama a API do Gemini (Google AI Studio). Sem dependências.
# Autentica com GEMINI_API_KEY (veja o .env.example).
FROM node:22-slim

ENV NODE_ENV=production

COPY package.json server.js /app/
RUN chmod -R a+rX /app
USER node
WORKDIR /app
EXPOSE 5000
CMD ["node", "/app/server.js"]
