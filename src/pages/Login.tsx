import { useState } from "react";
import { useI18n } from "../i18n";
import type { Backend, Role, Session } from "../lib/types";
import LoginCard from "./LoginCard";
import SignInForm from "./SignInForm";

// Choose admin or employee first, then sign in. An invitation already says who the person is, so it skips the choice.
export default function Login({ backend, onSignedIn }: { backend: Backend; onSignedIn: (s: Session) => void }) {
  const { t } = useI18n();
  const [arrival, setArrival] = useState(() => backend.arrival());
  const [role, setRole] = useState<Role | null>(arrival.role);
  const invited = arrival.invited;
  const go = (r: Role | null) => { setArrival({ ...arrival, problem: null }); setRole(r); };

  return (
    <LoginCard>
      {role || invited ? (
        <SignInForm key={role ?? "invited"} backend={backend} role={invited ? null : role} target={invited ? "invited" : role!} problem={arrival.problem}
          title={t(invited ? "invitedTitle" : role === "admin" ? "roleAdmin" : "roleEmployee")}
          help={invited || role === "employee" ? t("emailHelpEmployee") : undefined}
          onBack={invited ? undefined : () => go(null)}
          onSignedIn={async () => onSignedIn(await backend.enter(invited ? null : role))} />
      ) : (
        <>
          <div className="sec-title">{t("signInAs")}</div>
          <div className="login-opts">
            {([["admin", "roleAdmin", "roleAdminHelp"], ["employee", "roleEmployee", "roleEmployeeHelp"]] as const).map(([r, label, help]) => (
              <button key={r} className="btn" onClick={() => go(r)}><span>{t(label)}<small>{t(help)}</small></span></button>
            ))}
          </div>
          {arrival.problem === "invite expired" && <p role="alert" style={{ color: "var(--bad)", marginBottom: 0 }}>{t("inviteExpired")}</p>}
          {backend.mode === "demo" && (
            <button className="link-btn" style={{ marginTop: 14, color: "var(--muted)" }} onClick={async () => { (await import("../lib/demoBackend")).resetDemo(); location.reload(); }}>{t("resetDemo")}</button>
          )}
        </>
      )}
    </LoginCard>
  );
}
