// First Owner for a new install: npm run create-owner -- owner@client.com ["Full Name"]
// Prints a first password once; the Owner must change it at first sign-in. Run again for the same email: it stops.
import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const email = (process.argv[2] ?? "").trim().toLowerCase();
if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(email)) {
  console.error('usage: npm run create-owner -- owner@client.com ["Full Name"]');
  process.exit(1);
}
// optional: without it the app shows the email until an Owner sets a name on the Team page
const name = (process.argv[3] ?? "").trim().replace(/\s+/g, " ") || null;
if (name && name.length > 100) {
  console.error("Keep the name to 100 characters or fewer.");
  process.exit(1);
}
function need(name) {
  const v = process.env[name]?.trim();
  if (!v) { console.error(`${name} is not set: run scripts/setup_client.py first (it writes app/.env.local)`); process.exit(1); }
  return v;
}
const admin = createClient(need("SUPABASE_URL"), need("SUPABASE_SECRET_KEY"), { auth: { persistSession: false } });
const { data: existing } = await admin.from("app_users").select("email").eq("email", email).maybeSingle();
if (existing) {
  console.error(`${email} is already in app_users; an Owner can reset the password in the app`);
  process.exit(1);
}
const password = randomBytes(12).toString("base64url");
const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
if (error) {
  console.error(error.message);
  process.exit(1);
}
const { error: rowError } = await admin.from("app_users").insert({ email, name, user_id: data.user.id, role: "owner", created_by: "create-owner" });
if (rowError) {
  await admin.auth.admin.deleteUser(data.user.id);
  console.error(rowError.message);
  process.exit(1);
}
console.log(`Owner ${email} created. First password (shown once, change it at first sign-in): ${password}`);
