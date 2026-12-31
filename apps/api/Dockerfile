# CRMX API. Build from the repository root:
#   docker build -f apps/api/Dockerfile -t crmx-api .
FROM node:20-alpine AS build
RUN corepack enable && corepack prepare pnpm@8.14.0 --activate
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile
# Builds the API and the workspace packages it uses.
RUN pnpm --filter "@super-crm/api..." build
# A self-contained copy of the API with production dependencies only.
RUN pnpm --filter @super-crm/api deploy --prod /out

FROM node:20-alpine
ENV NODE_ENV=production PORT=4000 UPLOAD_DIR=/data/uploads
WORKDIR /app
COPY --from=build /out ./
RUN addgroup -S crmx && adduser -S crmx -G crmx \
  && mkdir -p /data/uploads /app/logs && chown -R crmx:crmx /data /app/logs
USER crmx
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:4000/health || exit 1
CMD ["node", "dist/index.js"]
