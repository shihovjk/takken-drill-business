import { useCallback, useEffect, useState } from "react";
import type { AwardRules } from "@core/award.ts";
import { TopBar } from "../../App";
import { useI18n } from "../../i18n";
import type { Backend, EmployeeRow, ExportRecord, Session } from "../../lib/types";
import Dashboard from "./Dashboard";
import MembersPage from "./MembersPage";
import ExportsPage from "./ExportsPage";
import RulesPage from "./RulesPage";

export type AdminData = { rows: EmployeeRow[]; exports: ExportRecord[]; rules: AwardRules };
export type Refresh = () => Promise<EmployeeRow[]>;

export default function AdminApp({ backend, session, onSignOut }: { backend: Backend; session: Session; onSignOut: () => void }) {
  const { t, lang } = useI18n();
  const [tab, setTab] = useState("dashboard");
  const [data, setData] = useState<AdminData | null>(null);
  const [toast, setToast] = useState("");

  const refresh = useCallback(async () => {
    const [rows, exports, rules] = await Promise.all([backend.employees(), backend.exports(), backend.rules()]);
    setData({ rows, exports, rules });
    return rows;
  }, [backend]);
  useEffect(() => { refresh(); }, [refresh]);

  const notify = (m: string) => { setToast(m); setTimeout(() => setToast(""), 2600); };

  return (
    <>
      <TopBar backend={backend} session={session} onSignOut={onSignOut} nav={{
        current: tab, go: setTab,
        items: [{ id: "dashboard", label: t("navDashboard") }, { id: "rules", label: t("navRules") }, { id: "members", label: lang === "ja" ? "社員の招待" : "Members" }, { id: "exports", label: t("navExports") }],
      }} />
      <main className="page">
        {!data ? <p className="muted">Loading…</p>
          : tab === "dashboard" ? <Dashboard backend={backend} data={data} refresh={refresh} notify={notify} />
          : tab === "rules" ? <RulesPage backend={backend} rules={data.rules} onSaved={() => { refresh(); notify(t("saved")); }} />
          : tab === "members" ? <MembersPage backend={backend} data={data} />
          : <ExportsPage backend={backend} data={data} notify={notify} />}
      </main>
      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  );
}
