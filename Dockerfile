# TUEGO tracker: one image with the whole workspace (keeps tsx for migrations and scripts).
FROM node:22-bookworm-slim
ENV NEXT_TELEMETRY_DISABLED=1 PNPM_HOME=/pnpm PATH=/pnpm:$PATH
RUN npm i -g pnpm@12.21.0
# Headless Chromium prints the campaign report to PDF (/api/export/pdf). Fonts give it fallbacks for any glyph
# the app's own font (Archivo) lacks.
RUN apt-get update \
  && apt-get install -y --no-install-recommends chromium fonts-dejavu-core fonts-liberation \
  && rm -rf /var/lib/apt/lists/*
ENV CHROMIUM_PATH=/usr/bin/chromium
WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile && pnpm --filter @tuego/web build
ENV NODE_ENV=production
EXPOSE 3210
CMD ["pnpm", "--filter", "@tuego/web", "exec", "next", "start", "-p", "3210", "-H", "0.0.0.0"]
