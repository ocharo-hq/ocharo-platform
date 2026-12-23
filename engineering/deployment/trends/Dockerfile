# syntax=docker/dockerfile:1
# Build context: engineering/codebase. The install and the publish take the BuildKit secret wod_packages_token.
FROM node:24.11.0-alpine AS spa
WORKDIR /spa
RUN corepack enable && corepack prepare pnpm@10.33.2 --activate
COPY ocharo-trends.frontend-services/package.json ocharo-trends.frontend-services/pnpm-workspace.yaml ocharo-trends.frontend-services/pnpm-lock.yaml ocharo-trends.frontend-services/.npmrc ./
COPY ocharo-trends.frontend-services/apps/web/package.json ./apps/web/
RUN --mount=type=secret,id=wod_packages_token,env=WOD_PACKAGES_TOKEN \
    --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --store-dir /pnpm/store
COPY ocharo-trends.frontend-services/apps/web/index.html ocharo-trends.frontend-services/apps/web/vite.config.ts ocharo-trends.frontend-services/apps/web/vitest.config.ts ocharo-trends.frontend-services/apps/web/tsconfig*.json ./apps/web/
COPY ocharo-trends.frontend-services/apps/web/src/ ./apps/web/src/
# `pnpm build` type-checks first, which reads the SFC check script and the tests.
COPY ocharo-trends.frontend-services/apps/web/scripts/ ./apps/web/scripts/
COPY ocharo-trends.frontend-services/apps/web/tests/ ./apps/web/tests/
ARG APP_VERSION
RUN pnpm build

FROM mcr.microsoft.com/dotnet/sdk:11.0.100 AS build
WORKDIR /src
# The restore reads the project files alone, so a code change keeps its layer.
COPY --parents ocharo-trends.backend-services/./*.props ocharo-trends.backend-services/./*.json ocharo-trends.backend-services/./NuGet.config \
    ocharo-trends.backend-services/./*/*.csproj ocharo-trends.backend-services/./*/packages.lock.json ./
# One build at a time holds the package cache, because NuGet's own locks stay inside a container.
RUN --mount=type=secret,id=wod_packages_token,env=WOD_PACKAGES_TOKEN \
    --mount=type=cache,id=nuget-packages,target=/root/.nuget/packages,sharing=locked \
    dotnet restore OcharoTrends.Api/OcharoTrends.Api.csproj -p:RestoreLockedMode=true -p:RestoreNoHttpCache=true
COPY ocharo-trends.backend-services/ ./
COPY --from=spa /spa/apps/web/dist ./OcharoTrends.Api/wwwroot
ARG APP_VERSION
ARG VCS_REF
# The publish restores again, with the secret: a builder may drop the package cache and keep the layer above.
# The lock files name no runtime, so it stays portable; the native files of the other platforms leave here.
RUN --mount=type=secret,id=wod_packages_token,env=WOD_PACKAGES_TOKEN \
    --mount=type=cache,id=nuget-packages,target=/root/.nuget/packages,sharing=locked \
    dotnet publish OcharoTrends.Api/OcharoTrends.Api.csproj -c Release -o /app \
    -p:RestoreLockedMode=true -p:RestoreNoHttpCache=true -p:UseAppHost=false \
    && arch="$(dpkg --print-architecture | sed 's/amd64/x64/')" \
    && find /app -regextype egrep -regex '/app/runtimes/[^/]+' ! -regex ".*/(any|(unix|linux)(-$arch)?)" -prune -exec rm -rf {} + \
    && rm -rf */bin

FROM mcr.microsoft.com/dotnet/aspnet:11.0 AS runtime
WORKDIR /app
RUN apt-get update && apt-get install --yes --no-install-recommends curl && rm -rf /var/lib/apt/lists/*
COPY --from=build /app ./
USER app
EXPOSE 8080
ENTRYPOINT ["dotnet", "OcharoTrends.Api.dll"]
