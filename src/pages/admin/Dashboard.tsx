import { useMemo, useState } from "react";
import { payMethodOf } from "@core/payout.ts";
import { useI18n } from "../../i18n";
import { flagText } from "../../lib/flags";
import { type Backend, type EmployeeRow, statusOf } from "../../lib/types";
import type { AdminData, Refresh } from "./AdminApp";
import DetailPanel from "./DetailPanel";
import EmployeeGrid, { type Filter } from "./EmployeeGrid";

const PENDING = ["proposed", "approved"];

export default function Dashboard({ backend, data, refresh, notify }: {
  backend: Backend; data: AdminData; refresh: Refresh; notify: (m: string) => void;
}) {
  const { t, tDoc, pick, yen } = useI18n();
  const { rows, exports, rules } = data;
  const method = payMethodOf(rules.payMethod);
  const [filter, setFilter] = useState<Filter>("all");
  const [selected, setSelected] = useState<string[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // The outcome of the last export stays on screen until closed (a toast is too easy to miss)
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  const kpi = useMemo(() => {
    const amount = (r: EmployeeRow) => (r.award ? r.award.examFee + r.award.passBonus : r.proposal.examFee + r.proposal.passBonus);
    const planned = rows.filter((r) => PENDING.includes(statusOf(r))).reduce((s, r) => s + amount(r), 0);
    // Only people the admin has confirmed as self-pay (a proposal alone does not count)
    const selfPay = rows.filter((r) => r.award?.status === "self_pay").length;
    const paid = exports.reduce((s, e) => s + e.total, 0);
    return { planned, selfPay, saved: selfPay * rules.examFee, paid };
  }, [rows, exports, rules]);

  const follow = rows.filter((r) => statusOf(r) === "follow_up");

  // Approve (the proposed or an edited amount) and export the payment CSV in one step
  const approveAndExport = async (ids: string[], edit?: { examFee: number; passBonus: number; note: string }) => {
    setBusy(true);
    setResult(null);
    try {
      const toConfirm = rows.filter((r) => ids.includes(r.userId) && !r.award).map((r) => r.userId);
      if (toConfirm.length) await backend.confirm(toConfirm, edit);
      const before = await refresh();
      const ready = before.filter((r) => ids.includes(r.userId) && r.award?.status === "approved");
      if (!ready.length) {
        setResult({ ok: true, text: pick("支給額が0円のため、自己負担で確定しました。", "The amount is 0, so this was confirmed as self-pay.") });
      } else {
        await backend.exportCsv(ready.map((r) => r.userId));
        await refresh();
        const total = ready.reduce((s, r) => s + r.award!.examFee + r.award!.passBonus, 0);
        const names = ready.map((r) => pick(r.name, r.nameEn)).join(pick("、", ", "));
        const noNumber = ready.filter((r) => !r.employeeNo).map((r) => pick(r.name, r.nameEn));
        setResult({ ok: true, text: pick(
          `${names}（${ready.length}人・合計${yen(total)}）を承認し、${t(`pmDoc_${method}`)}を保存しました。${t(`pmNext_${method}`)}`,
          `Approved ${names} (${ready.length}, ${yen(total)} in all) and saved the ${t(`pmDoc_${method}`)}. ${t(`pmNext_${method}`)}`) + (noNumber.length ? ` ${t("noEmployeeNo")}${noNumber.join(pick("、", ", "))}` : "") });
      }
      setSelected([]);
    } catch (e) {
      await refresh();
      setResult({ ok: false, text: pick("出力できませんでした：", "Export failed: ") + exportError(e instanceof Error ? e.message : String(e), pick) });
    }
    setBusy(false);
  };

  const open = rows.find((r) => r.userId === openId) || null;

  return (
    <div className="stack">
      <section className="kpis">
        <div className="card kpi"><div className="k">{t("kpiEmployees")}</div><div className="v">{rows.length}<small>{t("people")}</small></div><div className="s">&nbsp;</div></div>
        <div className="card kpi"><div className="k">{t("kpiPlanned")}</div><div className="v">{yen(kpi.planned)}</div><div className="s">{t("kpiPlannedSub")}</div></div>
        <div className="card kpi good"><div className="k">{t("kpiSelfPay")}</div><div className="v">{kpi.selfPay}<small>{t("people")}</small></div><div className="s">{t("kpiSaved")} {yen(kpi.saved)}</div></div>
        <div className="card kpi"><div className="k">{t("kpiPaid")}</div><div className="v">{yen(kpi.paid)}</div><div className="s">{exports.reduce((s, e) => s + e.count, 0)}{t("people")}</div></div>
      </section>

      <section className="card check-card">
        <div className="check-head"><h2>{t("checkTitle")}</h2></div>
        <p className="check-lead">{t("checkLead").replace("{h}", String(Math.round((rules.minMinutes / 60) * 10) / 10))}</p>
        {follow.length > 0 && (
          <>
            <div className="sec-title">{t("needsFollow")}</div>
            <ul className="follow-list">
              {follow.map((r) => {
                const code = r.proposal.flags.find((f) => f !== "inconsistent" && f !== "category_gap");
                return <li key={r.userId}><button onClick={() => setOpenId(r.userId)}>{pick(r.name, r.nameEn)}</button><span className="muted">{code && pick(...flagText(code, r.metrics, rules))}</span></li>;
              })}
            </ul>
          </>
        )}
      </section>

      <section className="card grid-card">
        <div className="grid-tools">
          <div className="tabs" role="tablist">
            {([["all", t("filterAll")], ["follow", t("filterFollow")], ["pending", t("filterPending")], ["paid", t("filterPaid")]] as [Filter, string][]).map(([f, label]) => (
              <button key={f} className={filter === f ? "on" : ""} onClick={() => setFilter(f)}>{label}<span className="n">{countFor(rows, f)}</span></button>
            ))}
          </div>
          <span className="spacer" />
          {selected.length > 0
            ? <span className="muted">{selected.length}{t("selected")}</span>
            : <span className="muted" style={{ fontSize: 12, maxWidth: 420 }}>{t("selectHint")}</span>}
          <button className="btn pay" disabled={!selected.length || busy} onClick={() => approveAndExport(selected)}>{busy ? t("exporting") : tDoc("bulkApprove", method)}</button>
        </div>
        {result && (
          <div className={`pay-result ${result.ok ? "ok" : "ng"}`} role="status">
            <span>{result.ok ? "✓ " : "! "}{result.text}</span>
            <button className="link" onClick={() => setResult(null)} aria-label={pick("閉じる", "Close")}>×</button>
          </div>
        )}
        <EmployeeGrid rows={rows} rules={rules} filter={filter} onOpen={setOpenId} onSelect={setSelected} />
      </section>

      {open && (
        <DetailPanel key={open.userId} row={open} rules={rules} backend={backend} busy={busy} onClose={() => setOpenId(null)}
          onApprove={(edit) => approveAndExport([open.userId], edit)}
          onChanged={async (msg) => { await refresh(); if (msg) notify(msg); }} />
      )}
    </div>
  );
}

// Server messages (English) shown to the admin in their language
function exportError(msg: string, pick: (ja: string, en: string) => string) {
  if (msg.includes("nothing approved to export")) return pick("出力できる承認済みの社員がいません。", msg);
  if (msg.includes("already exported")) return pick("すでに出力済みです。「支給の履歴」からもう一度ダウンロードできます。", msg);
  return msg;
}

export function matches(r: EmployeeRow, f: Filter) {
  const s = statusOf(r);
  if (f === "follow") return s === "follow_up" || s === "self_pay";
  if (f === "pending") return s === "proposed" || s === "approved";
  if (f === "paid") return s === "exported";
  return true;
}
const countFor = (rows: EmployeeRow[], f: Filter) => rows.filter((r) => matches(r, f)).length;
