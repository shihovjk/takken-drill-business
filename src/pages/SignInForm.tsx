import { useState } from "react";
import { useI18n, type Key } from "../i18n";
import type { Backend, Role } from "../lib/types";

const KEYS: Record<string, Key> = {
  "not a member": "notMember", "wrong account": "wrongAccount", "invite expired": "inviteExpired", google: "googleFailed",
  wait: "codeWait", "bad code": "badCode", "mail failed": "mailFailed", "operator only": "opOnly",
};
export const problemKey = (msg: string, role: Role | null): Key | null =>
  msg === "wrong role" ? (role === "admin" ? "wrongRoleAdmin" : "wrongRoleEmployee") : KEYS[msg] ?? null;

// Google first; a one-time code by email for people without Google. There are no passwords.
export default function SignInForm({ backend, role, target, title, help, onBack, problem, onSignedIn }: {
  backend: Backend; role: Role | null; target: Role | "invited" | "operator"; title: string; help?: string;
  onBack?: () => void; problem?: string | null; onSignedIn: () => Promise<void>;
}) {
  const { t } = useI18n();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(problem ?? null);
  const sample = backend.sampleEmail(role ?? "employee");

  const run = async (work: () => Promise<void>) => {
    setError(null); setBusy(true);
    try { await work(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    setBusy(false);
  };
  const send = () => run(async () => {
    await backend.sendCode(email.trim());
    if (sample) await onSignedIn(); else { setCode(""); setSent(true); }
  });
  const key = error && problemKey(error, role);

  return (
    <>
      <div className="login-role">
        <b>{title}</b>
        {sent ? <button type="button" className="link-btn" onClick={() => { setSent(false); setError(null); }}>{t("back")}</button>
          : onBack && <button type="button" className="link-btn" onClick={onBack}>{t("back")}</button>}
      </div>
      {sent ? (
        <form onSubmit={(e) => { e.preventDefault(); run(async () => { await backend.verifyCode(email.trim(), code); await onSignedIn(); }); }}>
          <p role="status" style={{ marginTop: 0 }}>{t("codeSent").replace("{email}", email.trim())}</p>
          <label className="field"><span>{t("code")}</span>
            <input className="code-input" required autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={12} value={code} onChange={(e) => setCode(e.target.value)} />
          </label>
          <button className="btn primary" type="submit" disabled={busy}>{t("signIn")}</button>
          <p style={{ margin: "14px 0 0" }}><button type="button" className="link-btn" style={{ color: "var(--muted)" }} disabled={busy} onClick={send}>{t("codeAgain")}</button></p>
        </form>
      ) : (
        <>
          {help && <p className="muted" style={{ marginTop: 0 }}>{help}</p>}
          {!sample && (
            <>
              <button type="button" className="btn google-btn" disabled={busy} onClick={() => run(() => backend.signInWithGoogle(target))}>
                <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.700 1.200 9.200 3.600l6.900-6.900C35.900 2.400 30.500 0 24 0 14.600 0 6.500 5.400 2.600 13.200l8 6.200C12.400 13.700 17.700 9.500 24 9.500z"/><path fill="#4285F4" d="M47 24.600c0-1.600-.200-3.100-.4-4.600H24v9h12.900c-.6 3-2.200 5.500-4.800 7.200l7.700 6C44.400 38 47 31.900 47 24.600z"/><path fill="#FBBC05" d="M10.500 28.600a14.500 14.500 0 0 1 0-9.200l-8-6.200a24 24 0 0 0 0 21.600l8-6.200z"/><path fill="#34A853" d="M24 48c6.500 0 11.900-2.100 15.900-5.800l-7.700-6c-2.200 1.500-4.900 2.300-8.200 2.300-6.300 0-11.600-4.200-13.500-9.900l-8 6.200C6.500 42.600 14.600 48 24 48z"/></svg>
                {t("google")}
              </button>
              <div className="or"><span>{t("orEmail")}</span></div>
            </>
          )}
          <form onSubmit={(e) => { e.preventDefault(); send(); }}>
            <label className="field"><span>{t("email")}</span>
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder={sample ?? undefined} />
            </label>
            <button className={sample ? "btn primary" : "btn"} type="submit" disabled={busy}>{t(sample ? "signIn" : "sendCode")}</button>
          </form>
          {!sample && <p className="muted" style={{ margin: "16px 0 0", fontSize: 12 }}>{t("sharedPc")}</p>}
        </>
      )}
      {error && <p role="alert" style={{ color: "var(--bad)", marginBottom: 0 }}>{key ? t(key) : error}</p>}
    </>
  );
}
