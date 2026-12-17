// Adds a customer company and invites its first admin (there is no self sign-up yet).
//
//   node scripts/create-company.ts "<company name>" <admin email> "<admin name>"
//
// Env (in .env, never commit real values): SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SITE_URL
// The admin gets Supabase's invitation email; the link is also printed in case the email does not arrive.
import { createClient } from "@supabase/supabase-js";

const [name, email, adminName] = process.argv.slice(2);
if (!name || !email || !adminName) {
  console.error('usage: node scripts/create-company.ts "<company name>" <admin email> "<admin name>"');
  process.exit(1);
}
const env = (k: string) => { const v = process.env[k]; if (!v) throw new Error(`${k} is not set`); return v; };
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
const site = env("SITE_URL");

const { data: company, error } = await db.from("companies").insert({ name }).select("id").single();
if (error) throw new Error(error.message);
const { data: inv, error: invError } = await db.from("invitations")
  .insert({ company_id: company.id, email: email.toLowerCase(), display_name: adminName, role: "admin" }).select("token").single();
if (invError) throw new Error(invError.message);

const link = `${site}/?invite=${inv.token}`;
const { error: mailError } = await db.auth.admin.inviteUserByEmail(email, { redirectTo: link });
console.log(`company ${company.id}: ${name}`);
// An existing account (e.g. someone who already uses takken-drill.com) cannot be invited again; send the link instead
console.log(mailError ? `invitation email not sent (${mailError.message}); send this link: ${link}` : `invitation sent to ${email} (${link})`);
