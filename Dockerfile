# Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.
FROM debian:trixie-slim AS mesen
ARG TARGETARCH
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl unzip \
 && case "$TARGETARCH" in \
      amd64) build=Linux_x64; sum=7a9947575cc198209f743fef83fb2b702b786ea705506bdf3f2aea01ab7c1ce9 ;; \
      arm64) build=Linux_ARM64; sum=b0e028f616ab61ae3247f720a80cbe696a29fcbbf01aec0f0103b3b66b3f4dad ;; \
      *) echo "Mesen has no Linux build for $TARGETARCH" >&2; exit 1 ;; \
    esac \
 && curl -fsSL -o /tmp/mesen.zip "https://github.com/SourMesen/Mesen2/releases/download/2.1.1/Mesen_2.1.1_$build.zip" \
 && echo "$sum  /tmp/mesen.zip" | sha256sum -c - \
 && unzip -q /tmp/mesen.zip -d /opt/mesen

FROM node:22-trixie-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends cc65 chromium libsdl2-2.0-0 \
 && rm -rf /var/lib/apt/lists/*
COPY --from=mesen /opt/mesen /opt/mesen

WORKDIR /opt/pocketcart
COPY package.json package-lock.json ./
# Node looks for packages in every parent folder of a script, so /node_modules serves whatever is mounted at /work.
RUN npm ci --omit=dev && mv node_modules / && rm -rf /root/.npm

# Mesen is a .NET program and stops at start-up when the system has no ICU library unless told to do without it.
ENV CHROMIUM_PATH=/usr/bin/chromium PCART_NO_SANDBOX=1 HOME=/tmp \
    MESEN_PATH=/opt/mesen/Mesen DOTNET_SYSTEM_GLOBALIZATION_INVARIANT=1
WORKDIR /work
