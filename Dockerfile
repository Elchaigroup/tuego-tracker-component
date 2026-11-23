# TUEGO tracker: one image with the whole workspace (keeps tsx for migrations and scripts).
FROM node:22-bookworm-slim
ENV NEXT_TELEMETRY_DISABLED=1 PNPM_HOME=/pnpm PATH=/pnpm:$PATH
RUN npm i -g pnpm@12.21.0
WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile && pnpm --filter @tuego/web build
ENV NODE_ENV=production
EXPOSE 3210
CMD ["pnpm", "--filter", "@tuego/web", "exec", "next", "start", "-p", "3210", "-H", "0.0.0.0"]
