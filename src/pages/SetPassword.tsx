import { useState } from "react";
import { useI18n } from "../i18n";
import type { Backend } from "../lib/types";
import LoginCard from "./LoginCard";

// Shown after opening an invitation or password-reset email, before anything else in the app
export default function SetPassword({ backend, onDone }: { backend: Backend; onDone: () => void }) {
  const { t } = useI18n();
  const [pw, setPw] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (pw !== again) { setError(t("pwMismatch")); return; }
    setError(""); setBusy(true);
    try { await backend.setPassword(pw); onDone(); }
    catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg === "same_password" ? t("pwSame") : msg === "weak_password" ? t("pwWeak") : msg);
      setBusy(false);
    }
  };
  return (
    <LoginCard>
      <form onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div className="login-role"><b>{t("setPwTitle")}</b></div>
        <p className="muted" style={{ marginTop: 0 }}>{t("setPwLead")}</p>
        <label className="field"><span>{t("newPassword")}</span><input type="password" required minLength={8} autoFocus value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" /></label>
        <label className="field"><span>{t("newPassword2")}</span><input type="password" required minLength={8} value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" /></label>
        <button className="btn primary" type="submit" disabled={busy}>{t("setPwSave")}</button>
      </form>
      {error && <p role="alert" style={{ color: "var(--bad)", marginBottom: 0 }}>{error}</p>}
    </LoginCard>
  );
}
