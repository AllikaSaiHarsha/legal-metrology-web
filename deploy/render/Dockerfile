# syntax=docker/dockerfile:1
# Keep both repositories independent. Fetch a reviewed immutable backend commit.
FROM python:3.12-slim-bookworm AS vision
WORKDIR /vision
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates \
    && git init -q && git remote add origin https://github.com/AllikaSaiHarsha/legal-metrology-backend.git \
    && git fetch --depth 1 origin d0927c8139852c1292a19a24678cc1a899dadcb9 \
    && git checkout FETCH_HEAD -- app requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

FROM node:22-bookworm-slim AS web
WORKDIR /web
RUN apt-get update && apt-get install -y --no-install-recommends openssl
COPY package*.json ./
COPY prisma ./prisma
RUN npm ci
COPY . .
ARG NEXT_PUBLIC_ROUNDS_MAP_STYLE
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM web AS production-deps
RUN npm prune --omit=dev --ignore-scripts && node -e "require('@prisma/client')"

FROM python:3.12-slim-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends libstdc++6 openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/* && useradd --create-home rounds
COPY --from=vision /usr/local/ /usr/local/
COPY --from=vision /vision/app /vision/app
COPY --from=web /usr/local/bin/node /usr/local/bin/node
WORKDIR /web
COPY --from=production-deps /web/node_modules ./node_modules
COPY --from=web /web/package.json ./
COPY --from=web --chown=rounds:rounds /web/.next ./.next
COPY --from=web /web/public ./public
COPY scripts/rounds-production.mjs ./scripts/
COPY deploy/render/start.py /start.py
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PYTHONDONTWRITEBYTECODE=1 MALLOC_ARENA_MAX=2
USER rounds
EXPOSE 10000
CMD ["python", "-u", "/start.py"]
