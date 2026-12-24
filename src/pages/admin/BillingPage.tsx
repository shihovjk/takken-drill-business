import { useState } from "react";
import type { Billing, BillingMethod } from "@core/billing.ts";
import { useI18n } from "../../i18n";
import type { Backend } from "../../lib/types";

// The company's own monthly fee. Cards and transfers are handled on Stripe's pages.
export default function BillingPage({ backend, billing: b, error, justPaid, refresh }: {
  backend: Backend; billing: Billing | null; error: string; justPaid: boolean; refresh: () => Promise<void>;
}) {
  const { t, yen, lang } = useI18n();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState("");
  const day = (s: string) => new Date(s).toLocaleDateString(lang === "ja" ? "ja-JP" : "en-US");

  // Go to Stripe's page when there is one, otherwise show the new state here
  const run = async (action: () => Promise<string | null>) => {
    setBusy(true); setFailed("");
    try {
      const url = await action();
      if (url) { location.assign(url); return; }
    } catch (e) { setFailed(e instanceof Error ? e.message : String(e)); }
    await refresh();
    setBusy(false);
  };

  if (!b) return <p className="muted" role={error ? "alert" : undefined}>{error || "Loading…"}</p>;
  const sub = b.subscription;
  const monthly = b.unitAmount * Math.max(1, b.employees);
  const start = (m: BillingMethod) => {
    if (m === "bank" && !confirm(t("blBankAsk").replace("{yen}", yen(monthly)))) return;
    run(() => backend.startBilling(m));
  };

  return (
    <div className="stack" style={{ maxWidth: 760 }}>
      <div className="card">
        <h2>{t("blTitle")}</h2>
        {justPaid && sub && <p className="bill-ok" role="status">{t("blDone")}</p>}
        {sub ? (
          <>
            <table className="amounts"><tbody>
              <tr><td>{t("blStatus")}</td><td><span className={`badge ${sub.status === "active" ? "b-exported" : "b-overdue"}`}>{t(sub.status === "active" ? "blActive" : "blPastDue")}</span></td></tr>
              {sub.startedAt && <tr><td>{t("blStarted")}</td><td>{day(sub.startedAt)}</td></tr>}
              <tr><td>{t("blMethod")}</td><td>{t(sub.method === "card" ? "blCard" : "blBank")}</td></tr>
              <tr><td>{t("blQuantity")}</td><td>{sub.quantity}{t("people")}</td></tr>
              <tr><td>{t("blMonthly")}</td><td>{yen(b.unitAmount * sub.quantity)}</td></tr>
              {sub.endsAt ? <tr><td>{t("blEnds")}</td><td>{day(sub.endsAt)}</td></tr>
                : sub.nextAt && <tr><td>{t("blNext")}</td><td>{day(sub.nextAt)}</td></tr>}
            </tbody></table>
            <p className="muted" style={{ fontSize: 13 }}>{t("blCount")}</p>
            <button className="btn" disabled={busy} onClick={() => run(() => backend.billingPortal())}>{t(sub.method === "card" ? "blPortal" : "blPortalBank")}</button>
          </>
        ) : (
          <>
            <p style={{ margin: "0 0 4px" }}>{t("blPrice").replace("{yen}", yen(b.unitAmount))}・{t("blNow").replace("{n}", String(b.employees))}</p>
            <p className="bill-total">{t("blMonthly")} <b>{yen(monthly)}</b></p>
            {!b.ready ? <p className="muted">{t("blNotReady")}</p> : (
              <>
                <div className="sec-title">{t("blChoose")}</div>
                <div className="bill-options">
                  <div><b>{t("blCard")}</b><p className="muted">{t("blCardHelp")}</p><button className="btn primary" disabled={busy} onClick={() => start("card")}>{t("blCardGo")}</button></div>
                  <div><b>{t("blBank")}</b><p className="muted">{t("blBankHelp")}</p><button className="btn primary" disabled={busy} onClick={() => start("bank")}>{t("blBankGo")}</button></div>
                </div>
                <p className="muted" style={{ margin: "12px 0 0", fontSize: 13 }}>{t("blCount")}</p>
              </>
            )}
          </>
        )}
        {(failed || error) && <p role="alert" style={{ color: "var(--bad)", marginBottom: 0 }}>{failed || error}</p>}
      </div>

      {(sub || b.invoices.length > 0) && (
        <div className="card">
          <h2>{t("blInvoices")}</h2>
          {b.invoices.length === 0 ? <p className="muted">{t("blNoInvoices")}</p> : (
            <table className="amounts"><tbody>
              {b.invoices.map((i) => {
                const unpaid = i.status === "open" || i.status === "overdue";
                return (
                  <tr key={i.id}>
                    <td>{day(i.at)}<div className="muted" style={{ fontSize: 12.5 }}>{i.number}</div></td>
                    <td><span className={`badge ${i.status === "paid" ? "b-exported" : i.status === "overdue" ? "b-overdue" : "b-proposed"}`}>{t(`inv_${i.status}`)}</span>
                      {unpaid && i.dueAt && <div className="muted" style={{ fontSize: 12.5 }}>{t("blDue")} {day(i.dueAt)}</div>}</td>
                    <td>{yen(i.amount)}</td>
                    <td style={{ width: 1 }}>{i.url && <a className="btn ghost" style={{ whiteSpace: "nowrap" }} href={i.url} target="_blank" rel="noopener noreferrer">{t(unpaid ? "blPayInvoice" : "blOpenInvoice")}</a>}</td>
                  </tr>
                );
              })}
            </tbody></table>
          )}
        </div>
      )}
    </div>
  );
}
