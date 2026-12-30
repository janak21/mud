// The live demo (demo/README.md): the same app over invented data, open to anyone, read only. MUD_DEMO=1 turns it on.
// What makes it read only is the database: the demo's two roles can read and nothing else (demo/readonly.sql). The checks
// here only say so in plain words.
export const isDemo = (env: Record<string, string | undefined> = process.env) => env.MUD_DEMO === "1";

export const DEMO_COOKIE = "mud_demo"; // set by the "Open the demo" button, so a visitor sees the sign-in page first
export const DEMO_USER = "00000000-0000-4000-8000-000000000001"; // the one person in the demo's database, Guest
export const DEMO_NOTE = "The demo doesn't save changes.";
export const DEMO_AI_NOTE = "Email runs are off in the demo.";
export const REPO_URL = "https://github.com/janak21/mud";
