# Container `ia`: Claude Code em modo não interativo (-p) atrás de um HTTP mínimo.
# Autentica pela assinatura com CLAUDE_CODE_OAUTH_TOKEN (gerado com `claude setup-token`).
FROM node:22-slim

ENV DISABLE_AUTOUPDATER=1 \
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1 \
    NODE_ENV=production

RUN npm install -g @anthropic-ai/claude-code@2.1.308 && npm cache clean --force

COPY package.json server.js /app/
# o Claude Code grava configuração em $HOME: o usuário node (não root) tem /home/node gravável
RUN chmod -R a+rX /app && mkdir -p /home/node/.claude && chown -R node:node /home/node
USER node
ENV HOME=/home/node
WORKDIR /home/node
EXPOSE 5000
CMD ["node", "/app/server.js"]
