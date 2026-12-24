import { useState } from "react";
import { useI18n, type Key } from "../i18n";
import type { Backend, Role, Session } from "../lib/types";
import LoginCard from "./LoginCard";

// Choose admin or employee first, then sign in with an email address
export default function Login({ backend, linkExpired, onSignedIn }: { backend: Backend; linkExpired: boolean; onSignedIn: (s: Session) => void }) {
  const { t } = useI18n();
  const [role, setRole] = useState<Role | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [forgot, setForgot] = useState<"" | "ask" | "sent">("");
  const [error, setError] = useState(linkExpired ? t("linkExpired") : "");
  const [busy, setBusy] = useState(false);
  const sample = role && backend.sampleEmail(role);

  const choose = (r: Role | null) => { setRole(r); setForgot(""); setPassword(""); setError(""); };
  const signIn = async (r: Role) => {
    setError(""); setBusy(true);
    try { onSignedIn(await backend.signIn(email.trim(), password, r)); }
    catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const key: Key | null = msg === "wrong role" ? (r === "admin" ? "wrongRoleAdmin" : "wrongRoleEmployee")
        : msg === "not a member" ? "notMember" : /invalid login credentials/i.test(msg) ? "badLogin" : null;
      setError(key ? t(key) : msg);
      setBusy(false);
    }
  };
  const sendReset = async () => {
    setError(""); setBusy(true);
    try { await backend.sendPasswordReset(email.trim()); setForgot("sent"); }
    catch (e) { const msg = e instanceof Error ? e.message : String(e); setError(msg === "mail limit" ? t("mailLimit") : msg); }
    setBusy(false);
  };

  const forgotLink = <p style={{ margin: "14px 0 0" }}><button type="button" className="link-btn" style={{ color: "var(--muted)" }} onClick={() => { setForgot("ask"); setError(""); }}>{t("forgot")}</button></p>;

  return (
    <LoginCard>
        {forgot ? (
          <form onSubmit={(e) => { e.preventDefault(); sendReset(); }}>
            <div className="login-role">
              <b>{t("forgot")}</b>
              <button type="button" className="link-btn" onClick={() => { setForgot(""); setError(""); }}>{t("back")}</button>
            </div>
            {forgot === "sent" ? <p role="status" style={{ margin: 0 }}>{t("forgotSent").replace("{email}", email.trim())}</p> : (
              <>
                <p className="muted" style={{ marginTop: 0 }}>{t("forgotLead")}</p>
                <label className="field"><span>{t("email")}</span><input type="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" /></label>
                <button className="btn primary" type="submit" disabled={busy}>{t("forgotSend")}</button>
              </>
            )}
          </form>
        ) : !role ? (
          <>
            <div className="sec-title">{t("signInAs")}</div>
            <div className="login-opts">
              {([["admin", "roleAdmin", "roleAdminHelp"], ["employee", "roleEmployee", "roleEmployeeHelp"]] as const).map(([r, label, help]) => (
                <button key={r} className="btn" onClick={() => choose(r)}><span>{t(label)}<small>{t(help)}</small></span></button>
              ))}
            </div>
          </>
        ) : (
          <form onSubmit={(e) => { e.preventDefault(); signIn(role); }}>
            <div className="login-role">
              <b>{t(role === "admin" ? "roleAdmin" : "roleEmployee")}</b>
              <button type="button" className="link-btn" onClick={() => choose(null)}>{t("back")}</button>
            </div>
            <label className="field">
              <span>{t("email")}</span>
              <input type="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" placeholder={sample ?? undefined} />
              {role === "employee" && <small className="muted">{t("emailHelpEmployee")}</small>}
            </label>
            {!sample && (
              <label className="field"><span>{t("password")}</span><input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" /></label>
            )}
            <button className="btn primary" type="submit" disabled={busy}>{t("signIn")}</button>
            {!sample && forgotLink}
          </form>
        )}
        {error && <p role="alert" style={{ color: "var(--bad)", marginBottom: 0 }}>{error}</p>}
        {linkExpired && !role && !forgot && forgotLink}
        {backend.mode === "demo" && !role && (
          <button className="link-btn" style={{ marginTop: 14, color: "var(--muted)" }} onClick={async () => { (await import("../lib/demoBackend")).resetDemo(); location.reload(); }}>{t("resetDemo")}</button>
        )}
    </LoginCard>
  );
}
