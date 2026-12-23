# syntax=docker/dockerfile:1

# Build context: engineering/codebase/. Every RUN that installs or restores takes the BuildKit secret
# wod_packages_token (read:packages on GitHub Packages), so a local build passes it:
#   WOD_PACKAGES_TOKEN=... docker buildx build --secret id=wod_packages_token,env=WOD_PACKAGES_TOKEN ...
FROM node:24.11.0-bookworm-slim AS spa
WORKDIR /src/brand-workspace.frontend-services
RUN npm install --global pnpm@10.33.2
COPY --parents brand-workspace.frontend-services/./package.json brand-workspace.frontend-services/./pnpm-*.yaml brand-workspace.frontend-services/./.npmrc brand-workspace.frontend-services/./*/*/package.json ./
RUN --mount=type=secret,id=wod_packages_token,env=WOD_PACKAGES_TOKEN \
    --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --store-dir /pnpm/store
COPY brand-workspace.frontend-services/ ./
ARG APP_VERSION
ARG VCS_REF
RUN pnpm build

FROM mcr.microsoft.com/dotnet/sdk:11.0.100 AS build
WORKDIR /src
# The restore reads the project files alone, so a code change keeps its layer.
COPY --parents brand-workspace.backend-services/*.props brand-workspace.backend-services/*.json brand-workspace.backend-services/NuGet.Config brand-workspace.backend-services/*/*.csproj brand-workspace.backend-services/*/packages.lock.json \
    ocharo-brand.backend-services/*.props ocharo-brand.backend-services/*.json ocharo-brand.backend-services/NuGet.config ocharo-brand.backend-services/OcharoBrand.Domain/*.csproj ocharo-brand.backend-services/OcharoBrand.Domain/*.json \
    ocharo-catalogue.backend-services/*.props ocharo-catalogue.backend-services/*.json ocharo-catalogue.backend-services/NuGet.config ocharo-catalogue.backend-services/OcharoCatalogue.Domain/*.csproj ocharo-catalogue.backend-services/OcharoCatalogue.Domain/*.json ./
WORKDIR /src/brand-workspace.backend-services
# One build at a time holds the package cache, because NuGet's own locks stay inside a container.
RUN --mount=type=secret,id=wod_packages_token,env=WOD_PACKAGES_TOKEN \
    --mount=type=cache,id=nuget-packages,target=/root/.nuget/packages,sharing=locked \
    dotnet restore BrandWorkspace.Api/BrandWorkspace.Api.csproj -p:RestoreLockedMode=true -p:RestoreNoHttpCache=true
COPY brand-workspace.backend-services/ ./
# Shared domain projects are referenced by the adopted Commerce services.
COPY ocharo-brand.backend-services/OcharoBrand.Domain/ /src/ocharo-brand.backend-services/OcharoBrand.Domain/
COPY ocharo-catalogue.backend-services/OcharoCatalogue.Domain/ /src/ocharo-catalogue.backend-services/OcharoCatalogue.Domain/
COPY --from=spa /src/brand-workspace.backend-services/BrandWorkspace.Api/wwwroot/ ./BrandWorkspace.Api/wwwroot/
ARG APP_VERSION
ARG VCS_REF
# The publish restores again, with the secret: a builder may drop the package cache and keep the layer above.
# The lock files name no runtime, so it stays portable; the native files of the other platforms leave here.
RUN --mount=type=secret,id=wod_packages_token,env=WOD_PACKAGES_TOKEN \
    --mount=type=cache,id=nuget-packages,target=/root/.nuget/packages,sharing=locked \
    dotnet publish BrandWorkspace.Api/BrandWorkspace.Api.csproj \
    --configuration Release --output /app/publish \
    -p:BuildSpa=false -p:UseAppHost=false -p:RestoreLockedMode=true -p:RestoreNoHttpCache=true \
    && arch="$(dpkg --print-architecture | sed 's/amd64/x64/')" \
    && find /app/publish -regextype egrep -regex '/app/publish/runtimes/[^/]+' ! -regex ".*/(any|(unix|linux)(-$arch)?)" -prune -exec rm -rf {} + \
    && rm -rf */bin

FROM mcr.microsoft.com/dotnet/aspnet:11.0 AS runtime
WORKDIR /app
RUN apt-get update \
    && apt-get install --yes --no-install-recommends curl libfontconfig1 \
    && rm -rf /var/lib/apt/lists/* \
    && mkdir -p /var/lib/brand-workspace/keys \
    && chown app:app /var/lib/brand-workspace/keys \
    && chmod 700 /var/lib/brand-workspace/keys
COPY --from=build /app/publish/ ./
ENV ASPNETCORE_URLS=http://+:8080
USER app
RUN dotnet BrandWorkspace.Api.dll media verify
EXPOSE 8080
# A deployed target's AllowedHosts must include localhost (its probe host); 127.0.0.1 may be absent.
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
    CMD curl --fail --silent --show-error http://localhost:8080/health || exit 1
ENTRYPOINT ["dotnet", "BrandWorkspace.Api.dll"]
