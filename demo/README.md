# The live demo

One container that anyone can open: Mud, a real Postgres and the API program Supabase uses (PostgREST), filled by `scripts/demo.py`. No Supabase account, no keys, invented data only.

```bash
docker build -f demo/Dockerfile -t mud-demo . && docker run --rm -p 3000:3000 mud-demo
```

- **Read only.** The app's database user can read and nothing else (`readonly.sql`), so no screen can change a row. Every action that would save says so.
- **Nothing goes out.** There is no key for an AI model, an email tool or a CRM, so those parts are off.
- **It never gets old.** At each start, and once a day, every date moves so that the sample campaign ran today (`dates.sql`).
- **Only the app is reachable.** Postgres listens on a socket and PostgREST on localhost.

It keeps nothing between starts and needs one port (`PORT`, 3000 if not set), so any host that runs a container will do. On Vercel, `vercel.json` in the repo root points at this folder; set `PORT` to `3000` in the project's settings. Turn on Bot Protection and AI Bots in the project's firewall, so crawlers don't use up the free plan.

`start.mjs` starts the three processes and stops them all when one ends, so the host can restart the container.
