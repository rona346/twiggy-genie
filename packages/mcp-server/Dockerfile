# syntax=docker/dockerfile:1

FROM node:20-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json ./packages/shared/package.json
COPY packages/database/package.json ./packages/database/package.json
COPY packages/mcp-server/package.json ./packages/mcp-server/package.json

RUN npm ci --include=dev --include-workspace-root=true --workspace=@twiggy-genie/shared --workspace=@twiggy-genie/database --workspace=@twiggy-genie/mcp-server

COPY packages/shared ./packages/shared
COPY packages/database ./packages/database
COPY packages/mcp-server ./packages/mcp-server

RUN npm run build --workspace=@twiggy-genie/shared \
  && npm run build --workspace=@twiggy-genie/database \
  && npm run build --workspace=@twiggy-genie/mcp-server \
  && npm prune --omit=dev

FROM node:20-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=8080

COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/shared/package.json ./packages/shared/package.json
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/packages/database/package.json ./packages/database/package.json
COPY --from=builder /app/packages/database/dist ./packages/database/dist
COPY --from=builder /app/packages/mcp-server/package.json ./packages/mcp-server/package.json
COPY --from=builder /app/packages/mcp-server/dist ./packages/mcp-server/dist

USER node
EXPOSE 8080

CMD ["node", "packages/mcp-server/dist/index.js"]
