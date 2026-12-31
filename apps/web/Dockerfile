# CRMX web app. Build from the repository root:
#   docker build -f apps/web/Dockerfile -t crmx-web .
# By default the browser calls the API on the same address (/api), which the proxy forwards.
FROM node:20-alpine AS build
RUN corepack enable && corepack prepare pnpm@8.14.0 --activate
WORKDIR /repo
COPY . .
ARG NEXT_PUBLIC_API_URL=""
# Your own documents and support address, shown on the public pages. Left empty, the pages say they are not set.
ARG NEXT_PUBLIC_TERMS_URL=""
ARG NEXT_PUBLIC_PRIVACY_URL=""
ARG NEXT_PUBLIC_SUPPORT_EMAIL=""
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL} \
    NEXT_PUBLIC_TERMS_URL=${NEXT_PUBLIC_TERMS_URL} \
    NEXT_PUBLIC_PRIVACY_URL=${NEXT_PUBLIC_PRIVACY_URL} \
    NEXT_PUBLIC_SUPPORT_EMAIL=${NEXT_PUBLIC_SUPPORT_EMAIL} \
    NEXT_TELEMETRY_DISABLED=1
RUN pnpm install --frozen-lockfile
RUN pnpm --filter "@super-crm/web..." build

FROM node:20-alpine
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0 NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
RUN addgroup -S crmx && adduser -S crmx -G crmx
COPY --from=build --chown=crmx:crmx /repo/apps/web/.next/standalone ./
COPY --from=build --chown=crmx:crmx /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=crmx:crmx /repo/apps/web/public ./apps/web/public
USER crmx
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/login >/dev/null || exit 1
CMD ["node", "apps/web/server.js"]
