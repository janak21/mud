# syntax=docker/dockerfile:1
# The GTM app. One image serves any client: it holds no client data and no key. Settings (SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY,
# SUPABASE_SECRET_KEY) come from the environment when the container starts, and those decide the client, whose rules are in its
# own database. Build from the repo root:
#   docker build -f app/Dockerfile -t mud .
FROM node:24-slim AS deps
WORKDIR /app
COPY app/package.json app/package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM node:24-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY app/ ./
RUN npm run build

FROM node:24-slim AS run
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0 ENGINE_ROOT=/engine
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
# the drafting rules Claude Code also follows, the same for every client
COPY --chown=node:node prompts/ /engine/prompts/
# the skills and agents Claude Code runs, shown on the Knowledge section's Skills page
COPY --chown=node:node .claude/skills/ /engine/.claude/skills/
COPY --chown=node:node .claude/agents/ /engine/.claude/agents/
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD node -e "fetch('http://127.0.0.1:3000/login').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
