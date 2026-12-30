FROM node:24-bookworm-slim
WORKDIR /srv/rally
COPY app/package*.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund && npm cache clean --force
COPY app/ ./
USER node
CMD ["node","server.ts"]
