# The Mud app

The review app: Next.js, with Supabase for data and sign-in. Nothing in the browser talks to Supabase; every read and write goes through the server.

- `app/`: pages, route handlers and server actions
- `components/`: tables (AG Grid), the side panel, charts, the pain editor
- `lib/`: the rules, kept free of network code so the tests need none. Files ending in `-store.ts` do the reading and writing
- `DESIGN.md`: colours, type, spacing and which component to use

```bash
npm ci
npm run local     # production mode on http://localhost:3000, needs app/.env.local (scripts/setup_client.py writes it)
npm run dev       # while changing code
npm test && npm run lint
```

Setup and deploys are in the [guide](../docs/guide.md).
