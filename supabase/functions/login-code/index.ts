// Emails a one-time sign-in code, for people who do not use Google. No passwords are kept.
//   { email }
// The answer is the same whether or not the address is registered, so it cannot be used to look people up.
import { HttpError, serve } from "../_shared/http.ts";
import { sendMail } from "../_shared/mail.ts";

serve(async (_req, body, db) => {
  const email = String(body.email ?? "").trim().toLowerCase();
  if (email.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "email");
  // Only members, operators and invited people get one, at most one a minute and five an hour
  const { data: verdict, error } = await db.rpc("request_login_code", { addr: email });
  if (error) throw new Error(error.message);
  if (verdict === "wait") throw new HttpError(429, "wait");
  if (verdict !== "ok") return {};
  const { data, error: linkError } = await db.auth.admin.generateLink({ type: "magiclink", email });
  if (linkError) throw new Error(linkError.message);
  try {
    await sendMail(email, "ログインの確認コード", [
      "宅建過去問ドリル for Business のログイン画面に、次の確認コードを入力してください。",
      "", `　　${data.properties.email_otp}`, "",
      "コードは1時間、1回だけ使えます。ほかの人には教えないでください。",
      "心当たりがないときは、このメールは無視してください。",
    ]);
  } catch (e) {
    console.error("login code mail", e);
    throw new HttpError(502, "mail failed");
  }
  return {};
});
