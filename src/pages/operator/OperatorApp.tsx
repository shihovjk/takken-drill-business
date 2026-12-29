import { useCallback, useEffect, useState } from "react";
import type { CompanyRow, Overview } from "@core/billing.ts";
import { useI18n } from "../../i18n";
import type { Backend } from "../../lib/types";
import LoginCard from "../LoginCard";
import SignInForm from "../SignInForm";

// Only for the operator of this service, at /?operator. Nothing in the customers' screens links here,
// and the server refuses anyone who is not in the operators table.
export default function OperatorApp({ backend }: { backend: Backend }) {
  const { t, yen, lang } = useI18n();
  const [data, setData] = useState<Overview | null>(null);
  const [state, setState] = useState<"loading" | "login" | "ready">("loading");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try { setData(await backend.overview()); setState("ready"); }
    catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg === "login" ? backend.arrival().problem ?? "" : msg);
      setState("login");
    }
  }, [backend]);
  useEffect(() => { load(); }, [load]);

  if (state === "loading") return <div className="login"><span className="muted">Loading…</span></div>;
  if (state === "login" || !data) return (
    <LoginCard>
      <SignInForm key={error} backend={backend} role={null} target="operator" title={t("opTitle")} problem={error} onSignedIn={load} />
    </LoginCard>
  );

  const day = (s: string | null) => (s ? new Date(s).toLocaleDateString(lang === "ja" ? "ja-JP" : "en-US") : "—");
  const contracted = data.rows.filter((r) => r.contract);
  const kpis: [string, string][] = [
    [t("opCompanies"), String(data.rows.length)],
    [t("opEmployees"), String(data.rows.reduce((s, r) => s + r.employees, 0))],
    [t("opMonthly"), yen(contracted.reduce((s, r) => s + r.monthly, 0))],
    [t("opNoContract"), String(data.rows.length - contracted.length)],
  ];
  const tone: Record<CompanyRow["state"], string> = { overdue: "b-overdue", none: "b-proposed", ended: "b-proposed", ending: "b-proposed", active: "b-exported" };
  return (
    <>
      <header className="topbar"><div className="topbar-in">
        <div className="brand" style={{ flex: 1 }}><span className="brand-mark">宅</span>{t("opTitle")}</div>
        <button className="link-btn" onClick={async () => { await backend.signOut(); setData(null); setState("login"); }}>{t("signOut")}</button>
      </div></header>
      <main className="page stack">
        <section className="kpis">{kpis.map(([k, v]) => <div key={k} className="card kpi"><div className="k">{k}</div><div className="v">{v}</div></div>)}</section>
        {!data.ready && <p className="muted" style={{ margin: 0 }}>{t("opNoStripe")}</p>}
        <div className="card op-card">
          <table className="op-table">
            <thead><tr>{(["opCompany", "opState", "opEmployees", "opBilled", "blMonthly", "opUnpaid", "blMethod", "opStarted", "blNext"] as const).map((k) => <th key={k}>{t(k)}</th>)}<th /></tr></thead>
            <tbody>
              {data.rows.map((r) => (
                <tr key={r.id}>
                  <td><b>{r.name}</b><div className="muted">{t("opSince")} {day(r.since)}</div></td>
                  <td><span className={`badge ${tone[r.state]}`}>{t(`opState_${r.state}`)}</span></td>
                  <td className="num">{r.employees}</td>
                  <td className="num">{r.contract?.quantity ?? "—"}</td>
                  <td className="num">{r.contract ? yen(r.monthly) : <span className="muted">{t("opExpected").replace("{yen}", yen(r.monthly))}</span>}</td>
                  <td className="num">{r.unpaid ? <>{yen(r.unpaid)}{r.dueAt && <div className={r.state === "overdue" ? "lo" : "muted"}>{t("blDue")} {day(r.dueAt)}</div>}</> : "—"}</td>
                  <td>{r.contract ? t(r.contract.method === "card" ? "blCard" : "blBank") : "—"}</td>
                  <td>{day(r.contract?.startedAt ?? null)}</td>
                  <td>{r.contract?.endsAt ? `${t("blEnds")} ${day(r.contract.endsAt)}` : day(r.contract?.nextAt ?? null)}</td>
                  <td>{r.stripeUrl && <a className="btn ghost sm" href={r.stripeUrl} target="_blank" rel="noopener noreferrer">Stripe</a>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {data.rows.length === 0 && <p className="muted">{t("opEmpty")}</p>}
        </div>
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>{t("opNote")}</p>
      </main>
    </>
  );
}
