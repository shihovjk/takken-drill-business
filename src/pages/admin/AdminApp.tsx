import { useCallback, useEffect, useState } from "react";
import type { Billing } from "@core/billing.ts";
import type { AwardRules } from "@core/award.ts";
import { TopBar } from "../../App";
import { useI18n } from "../../i18n";
import type { Backend, EmployeeRow, ExportRecord, Session } from "../../lib/types";
import BillingPage from "./BillingPage";
import Dashboard from "./Dashboard";
import MembersPage from "./MembersPage";
import ExportsPage from "./ExportsPage";
import RulesPage from "./RulesPage";

export type AdminData = { rows: EmployeeRow[]; exports: ExportRecord[]; rules: AwardRules };
export type Refresh = () => Promise<EmployeeRow[]>;

export default function AdminApp({ backend, session, onSignOut }: { backend: Backend; session: Session; onSignOut: () => void }) {
  const { t, lang } = useI18n();
  // Stripe's pages return to /?billing=done or /?billing=back
  const [returned] = useState(() => new URLSearchParams(location.search).get("billing"));
  const [tab, setTab] = useState(returned ? "billing" : "dashboard");
  const [billing, setBilling] = useState<Billing | null>(null);
  const [billingError, setBillingError] = useState("");
  const [data, setData] = useState<AdminData | null>(null);
  const [toast, setToast] = useState("");

  const refresh = useCallback(async () => {
    const [rows, exports, rules] = await Promise.all([backend.employees(), backend.exports(), backend.rules()]);
    setData({ rows, exports, rules });
    return rows;
  }, [backend]);
  useEffect(() => { refresh(); }, [refresh]);
  const refreshBilling = useCallback(async () => {
    try { setBilling(await backend.billing()); setBillingError(""); } catch (e) { setBillingError(e instanceof Error ? e.message : String(e)); }
  }, [backend]);
  useEffect(() => { refreshBilling(); if (returned) history.replaceState(null, "", location.pathname); }, [refreshBilling, returned]);
  const overdue = billing?.subscription?.status === "past_due" || billing?.invoices.some((i) => i.status === "overdue");

  const notify = (m: string) => { setToast(m); setTimeout(() => setToast(""), 2600); };

  return (
    <>
      <TopBar session={session} onSignOut={onSignOut} nav={{
        current: tab, go: setTab,
        items: [{ id: "dashboard", label: t("navDashboard") }, { id: "rules", label: t("navRules") }, { id: "members", label: lang === "ja" ? "社員の招待" : "Members" }, { id: "exports", label: t("navExports") }, { id: "billing", label: t("navBilling") }],
      }} />
      <main className="page">
        {overdue && tab !== "billing" && <p className="bill-warn" role="status">{t("blWarn")}<button className="btn" onClick={() => setTab("billing")}>{t("blCheck")}</button></p>}
        {tab === "billing" ? <BillingPage backend={backend} billing={billing} error={billingError} justPaid={returned === "done"} refresh={refreshBilling} />
          : !data ? <p className="muted">Loading…</p>
          : tab === "dashboard" ? <Dashboard backend={backend} data={data} refresh={refresh} notify={notify} />
          : tab === "rules" ? <RulesPage backend={backend} rules={data.rules} onSaved={() => { refresh(); notify(t("saved")); }} />
          : tab === "members" ? <MembersPage backend={backend} data={data} onChanged={() => { refresh(); refreshBilling(); }} notify={notify} />
          : <ExportsPage backend={backend} data={data} notify={notify} />}
      </main>
      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  );
}
