# syntax=docker/dockerfile:1
# Build context: engineering/codebase. The install and the publish take the BuildKit secret wod_packages_token.
FROM node:24.11.0-alpine AS spa
WORKDIR /spa
RUN corepack enable && corepack prepare pnpm@10.33.2 --activate
COPY ocharo-trends.frontend-services/package.json ocharo-trends.frontend-services/pnpm-workspace.yaml ocharo-trends.frontend-services/pnpm-lock.yaml ocharo-trends.frontend-services/.npmrc ./
COPY ocharo-trends.frontend-services/apps/web/package.json ./apps/web/
RUN --mount=type=secret,id=wod_packages_token,env=WOD_PACKAGES_TOKEN pnpm install --frozen-lockfile
COPY ocharo-trends.frontend-services/apps/web/index.html ocharo-trends.frontend-services/apps/web/vite.config.ts ocharo-trends.frontend-services/apps/web/vitest.config.ts ocharo-trends.frontend-services/apps/web/tsconfig*.json ./apps/web/
COPY ocharo-trends.frontend-services/apps/web/src/ ./apps/web/src/
# `pnpm build` type-checks first, which reads the SFC check script and the tests.
COPY ocharo-trends.frontend-services/apps/web/scripts/ ./apps/web/scripts/
COPY ocharo-trends.frontend-services/apps/web/tests/ ./apps/web/tests/
ARG APP_VERSION
RUN pnpm build

FROM mcr.microsoft.com/dotnet/sdk:11.0.100 AS build
WORKDIR /src
COPY ocharo-trends.backend-services/ ./
COPY --from=spa /spa/apps/web/dist ./OcharoTrends.Api/wwwroot
ARG APP_VERSION
ARG VCS_REF
RUN --mount=type=secret,id=wod_packages_token,env=WOD_PACKAGES_TOKEN \
    dotnet publish OcharoTrends.Api/OcharoTrends.Api.csproj -c Release -o /app -p:RestoreLockedMode=true -p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:11.0 AS runtime
WORKDIR /app
RUN apt-get update && apt-get install --yes --no-install-recommends curl && rm -rf /var/lib/apt/lists/*
COPY --from=build /app ./
USER app
EXPOSE 8080
ENTRYPOINT ["dotnet", "OcharoTrends.Api.dll"]
