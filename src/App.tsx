import { lazy, Suspense, useEffect, useState } from "react";
import { useI18n } from "./i18n";
import { loadBackend } from "./lib/backend";
import type { Backend, Session } from "./lib/types";
import Login from "./pages/Login";
import SetPassword from "./pages/SetPassword";

// Each side loads only its own code (the admin grid is the large part)
const AdminApp = lazy(() => import("./pages/admin/AdminApp"));
const OperatorApp = lazy(() => import("./pages/operator/OperatorApp"));
const isOperator = new URLSearchParams(location.search).has("operator");
const EmployeeApp = lazy(() => import("./pages/employee/EmployeeApp"));

export default function App() {
  const [backend, setBackend] = useState<Backend | null>(null);
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  const [step, setStep] = useState<"set" | "expired" | null>(null); // arrived from an email link

  useEffect(() => {
    loadBackend().then(async (b) => { setBackend(b); const s = await b.session(); setStep(await b.passwordStep()); setSession(s); });
  }, []);

  if (!backend || session === undefined) return <div className="login"><span className="muted">Loading…</span></div>;
  if (step === "set") return <SetPassword backend={backend} onDone={() => setStep(null)} />;
  if (isOperator) return <Suspense fallback={null}><OperatorApp backend={backend} /></Suspense>;
  if (!session) return <Login backend={backend} linkExpired={step === "expired"} onSignedIn={setSession} />;
  const signOut = async () => { await backend.signOut(); setSession(null); };
  return (
    <Suspense fallback={<div className="login"><span className="muted">Loading…</span></div>}>
      {session.role === "admin"
        ? <AdminApp backend={backend} session={session} onSignOut={signOut} />
        : <EmployeeApp backend={backend} session={session} onSignOut={signOut} />}
    </Suspense>
  );
}

export function TopBar({ session, nav, onSignOut }: {
  session: Session; onSignOut: () => void;
  nav: { items: { id: string; label: string }[]; current: string; go: (id: string) => void };
}) {
  const { t, lang, setLang, pick } = useI18n();
  return (
    <>
      <header className="topbar">
        <div className="topbar-in">
          <div className="brand"><span className="brand-mark">宅</span>{t("appName")}<span className="biz-tag">for Business</span></div>
          <nav className="nav">
            {nav.items.map((i) => <button key={i.id} className={nav.current === i.id ? "on" : ""} onClick={() => nav.go(i.id)}>{i.label}</button>)}
          </nav>
          <div className="top-right">
            <span className="who">{pick(session.companyName, session.companyNameEn)}・{pick(session.name, session.nameEn)}</span>
            <div className="lang">
              <button className={lang === "ja" ? "on" : ""} onClick={() => setLang("ja")}>日本語</button>
              <button className={lang === "en" ? "on" : ""} onClick={() => setLang("en")}>EN</button>
            </div>
            <button className="link-btn" onClick={onSignOut}>{t("signOut")}</button>
          </div>
        </div>
      </header>
    </>
  );
}
