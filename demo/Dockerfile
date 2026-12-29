# syntax=docker/dockerfile:1
# The live demo: see demo/README.md. Build from the repo root:  docker build -f demo/Dockerfile -t mud-demo .
FROM node:24-slim AS app
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY app/package.json app/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY app/ ./
RUN npm run build

FROM public.ecr.aws/supabase/postgrest:v16.8 AS postgrest

FROM postgres:17-bookworm AS base
COPY --from=postgrest /bin/postgrest /usr/local/bin/postgrest
COPY --from=app /usr/local/bin/node /usr/local/bin/node
COPY --chown=postgres:postgres demo/ /demo/

# The database: schema, example client and the sample campaign, run by the real engine
FROM base AS data
RUN apt-get update -qq && apt-get install -y -qq --no-install-recommends python3 python3-yaml > /dev/null
COPY --chown=postgres:postgres . /mud
USER postgres
RUN sh /demo/build.sh

FROM base AS run
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0 ENGINE_ROOT=/engine MUD_DEMO=1
COPY --from=app --chown=postgres:postgres /app/.next/standalone /app
COPY --from=app --chown=postgres:postgres /app/.next/static /app/.next/static
COPY --from=app --chown=postgres:postgres /app/public /app/public
COPY --chown=postgres:postgres prompts/ /engine/prompts/
COPY --chown=postgres:postgres .claude/skills/ /engine/.claude/skills/
COPY --chown=postgres:postgres .claude/agents/ /engine/.claude/agents/
COPY --from=data --chown=postgres:postgres /tmp/demo-run.txt /engine/demo-run.txt
COPY --from=data --chown=postgres:postgres --chmod=0700 /tmp/pgdata /pgdata
USER postgres
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["node", "/demo/start.mjs"]
