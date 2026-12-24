import { useState } from "react";
import { TEXT_CHAPTERS, textShort, type AwardRules } from "@core/award.ts";
import { payMethodOf } from "@core/payout.ts";
import WeeklyChart from "../../components/WeeklyChart";
import { useI18n } from "../../i18n";
import { flagText } from "../../lib/flags";
import { type Backend, type EmployeeRow, type ExamResult, statusOf } from "../../lib/types";

type Edit = { examFee: number; passBonus: number; note: string };

export default function DetailPanel({ row, rules, backend, busy, onClose, onApprove, onChanged }: {
  row: EmployeeRow; rules: AwardRules; backend: Backend; busy: boolean;
  onClose: () => void; onApprove: (edit?: Edit) => void; onChanged: (msg?: string) => Promise<void>;
}) {
  const { t, tDoc, pick, yen, lang } = useI18n();
  const method = payMethodOf(rules.payMethod);
  const { metrics: m, proposal: p, award: a } = row;
  const amount = a ?? p; // the decision once made, otherwise the proposal
  const flags = a?.flags ?? p.flags;
  const [mode, setMode] = useState<"none" | "edit" | "follow">("none");
  const [edit, setEdit] = useState<Edit>({ examFee: p.examFee, passBonus: p.passBonus, note: "" });
  const [msg, setMsg] = useState("");

  const short = textShort(rules, row.textChapters);
  const sec = lang === "ja" ? "秒" : " s";
  const status = statusOf(row);

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="panel" role="dialog" aria-label={pick(row.name, row.nameEn)}>
        <div className="panel-head">
          <div>
            <h2>{pick(row.name, row.nameEn)}</h2>
            <div className="sub">{pick(row.dept, row.deptEn)}</div>
            <div className="row" style={{ marginTop: 6, gap: 6 }}>
              <span className={`badge b-${status}`}>{t(`st_${status}` as never)}</span>
            </div>
          </div>
          <button className="x" onClick={onClose} aria-label={t("close")}>×</button>
        </div>

        <div className="panel-body">
          <div className="stats">
            <div className="stat"><div className="k">{t("predicted")}</div><div className="v">{m.predictedScore ?? "—"}<small>{lang === "ja" ? "点" : " pts"}</small></div></div>
            <div className="stat"><div className="k">{t("totalTime")}</div><div className="v">{(m.minutes / 60).toFixed(1)}<small>{lang === "ja" ? "時間" : "h"}</small></div></div>
            <div className="stat"><div className="k">{t("colAcc")}</div><div className="v">{m.accuracy ?? "—"}<small>%</small></div></div>
            <div className={`stat ${m.medianSec != null && m.medianSec < 20 ? "hl" : ""}`}><div className="k">{t("medianSpeed")}</div><div className="v">{m.medianSec ?? "—"}<small>{sec}</small></div></div>
            <div className={`stat ${(m.fastShare ?? 0) >= 30 ? "hl" : ""}`}><div className="k">{t("fastShare")}</div><div className="v">{m.fastShare ?? "—"}<small>%</small></div></div>
            <div className={`stat ${short ? "hl" : ""}`}><div className="k">{t("textRead")}</div><div className="v">{row.textChapters}<small> / {TEXT_CHAPTERS}</small></div></div>
          </div>
          {short && <p className="muted" style={{ margin: 0 }}>{t("textShortNote").replace("{n}", String(rules.minTextChapters))}</p>}

          <div>
            <div className="sec-title">{t("weekly")}</div>
            <WeeklyChart weeks={m.weeks} />
          </div>

          <div>
            <div className="sec-title">{t("checks")}</div>
            {flags.length === 0 ? <p className="muted" style={{ margin: 0 }}>{t("noChecks")}</p> : (
              <div className="reason"><ul className="flags">{flags.map((f) => <li key={f}>{pick(...flagText(f, m, rules))}</li>)}</ul></div>
            )}
          </div>

          <div>
            <div className="sec-title">{t("breakdown")}</div>
            <table className="amounts"><tbody>
              <tr><td>{t("examFee")}</td><td>{yen(amount.examFee)}</td></tr>
              <tr><td>{t("passBonus")}<span className="muted">（{t(`er_${row.examResult}` as never)}）</span></td><td>{yen(amount.passBonus)}</td></tr>
              <tr className="total"><td>{t("total")}</td><td>{yen(amount.examFee + amount.passBonus)}</td></tr>
            </tbody></table>
            {a?.status === "exported" && <p className="muted" style={{ margin: "8px 0 0", fontSize: 12.5 }}>{t("payTitle")}：{t(`pm_${payMethodOf(a.payMethod)}`)}</p>}
            {!a && <p className="muted" style={{ margin: "8px 0 0", fontSize: 12.5 }}>{t("proposalNote")}</p>}
            {a?.editedNote && <p className="muted" style={{ margin: "8px 0 0", fontSize: 12.5 }}>{t("editNote")}：{a.editedNote}</p>}
            {a && <p className="muted" style={{ margin: "8px 0 0", fontSize: 12.5 }}>{t("confirmedOn")}：{new Date(a.confirmedAt).toLocaleString()}</p>}
          </div>

          <label className="field" style={{ marginBottom: 0 }}>
            <span>{t("examResult")}</span>
            <select value={row.examResult} style={{ maxWidth: 200, padding: "6px 8px", borderRadius: 8, border: "1px solid var(--line)" }}
              onChange={async (e) => { await backend.setExamResult(row.userId, e.target.value as ExamResult); await onChanged(); }}>
              {(["pending", "passed", "failed"] as const).map((r) => <option key={r} value={r}>{t(`er_${r}`)}</option>)}
            </select>
          </label>

          {mode === "edit" && (
            <div className="form-inline">
              <label>{t("examFee")}（≤ {yen(rules.examFee)}）<input type="number" min={0} max={rules.examFee} value={edit.examFee} onChange={(e) => setEdit({ ...edit, examFee: Number(e.target.value) })} /></label>
              <label>{t("passBonus")}（≤ {yen(rules.passBonus)}）<input type="number" min={0} max={rules.passBonus} value={edit.passBonus} onChange={(e) => setEdit({ ...edit, passBonus: Number(e.target.value) })} /></label>
              <label>{t("editNote")}<input value={edit.note} onChange={(e) => setEdit({ ...edit, note: e.target.value })} /></label>
              <div className="row">
                <button className="btn pay" disabled={busy} onClick={() => onApprove(edit)}>{tDoc("approveExport", method)}</button>
                <button className="btn ghost" onClick={() => setMode("none")}>{t("cancel")}</button>
              </div>
            </div>
          )}
          {mode === "follow" && (
            <div className="form-inline">
              <label>{t("sendFollow")}<textarea rows={4} value={msg} onChange={(e) => setMsg(e.target.value)} /></label>
              <div className="row">
                <button className="btn primary" onClick={async () => { await backend.sendFollowUp(row.userId, msg); setMode("none"); await onChanged(t("sent")); }}>{t("sendFollow")}</button>
                <button className="btn ghost" onClick={() => setMode("none")}>{t("cancel")}</button>
              </div>
            </div>
          )}
        </div>

        {mode === "none" && status !== "exported" && (status !== "self_pay" || !a) && (
          <div className="panel-foot">
            {status === "proposed" && <>
              <button className="btn pay" disabled={busy} onClick={() => onApprove()}>{tDoc("approveExport", method)}</button>
              <button className="btn" onClick={() => setMode("edit")}>{t("editAmount")}</button>
            </>}
            {status === "follow_up" && <>
              <button className="btn primary" onClick={() => setMode("follow")}>{t("sendFollow")}</button>
              <button className="btn" onClick={() => setMode("edit")}>{t("approveAfterCheck")}</button>
              <button className="btn ghost" onClick={async () => { await backend.setSelfPay([row.userId]); await onChanged(); }}>{t("confirmSelfPay")}</button>
            </>}
            {status === "approved" && <button className="btn pay" disabled={busy} onClick={() => onApprove()}>{tDoc("exportNow", method)}</button>}
            {status === "self_pay" && <>
              <button className="btn primary" onClick={async () => { await backend.setSelfPay([row.userId]); await onChanged(); }}>{t("confirmSelfPay")}</button>
              <button className="btn" onClick={() => setMode("edit")}>{t("editAmount")}</button>
            </>}
          </div>
        )}
      </aside>
    </>
  );
}
