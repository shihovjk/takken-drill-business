// Emails go out through the SMTP account takken-drill.com already uses (secrets SMTP_*):
// Supabase's built-in mailer only delivers to our own team.
import nodemailer from "npm:nodemailer@6";

const USER = Deno.env.get("SMTP_USER") ?? "";
const PASS = Deno.env.get("SMTP_PASS") ?? "";

export async function sendMail(to: string, subject: string, lines: string[]): Promise<void> {
  if (!USER || !PASS) throw new Error("SMTP_USER and SMTP_PASS are not set");
  const mailer = nodemailer.createTransport({
    host: Deno.env.get("SMTP_HOST") ?? "smtp.gmail.com", port: 465, secure: true, auth: { user: USER, pass: PASS },
  });
  await mailer.sendMail({ from: { name: "宅建過去問ドリル for Business", address: USER }, to: { name: "", address: to }, subject, text: lines.join("\n") });
}
