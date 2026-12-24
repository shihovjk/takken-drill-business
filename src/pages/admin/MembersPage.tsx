import { useState } from "react";
import { cleanEmployeeNo } from "@core/payout.ts";
import { useI18n } from "../../i18n";
import type { Backend, EmployeeRow } from "../../lib/types";
import type { AdminData } from "./AdminApp";

// "佐藤健太", "佐藤 健太" and full-width letters or digits all match
const searchable = (v: string) => v.normalize("NFKC").toLowerCase().replace(/\s+/g, "");

// Invite employees. They get an email, set a password, consent to data sharing, and start studying.
export default function MembersPage({ backend, data, onChanged, notify }: { backend: Backend; data: AdminData; onChanged: () => void; notify: (m: string) => void }) {
  const { t, pick } = useI18n();
  // Server messages (English) shown to the admin in their language
  const say = (err: unknown) => {
    const msg = err instanceof Error ? err.message : String(err);
    return msg.includes("employee number already used") ? pick("この社員番号は、ほかの社員に使われています。", "Another employee already has this number.")
      : msg.includes("unpaid award") ? t("removeUnpaid") : msg;
  };
  const [f, setF] = useState({ email: "", name: "", department: "", employeeNo: "" });
  const [result, setResult] = useState<{ link: string; emailed: boolean } | null>(null);
  const [error, setError] = useState("");
  const [removing, setRemoving] = useState("");
  const remove = async (r: EmployeeRow) => {
    const name = pick(r.name, r.nameEn);
    if (!confirm(t("removeAsk").replace("{name}", name))) return;
    setRemoving(r.userId);
    try { await backend.removeEmployee(r.userId); notify(t("removed").replace("{name}", name)); }
    catch (err) { notify(say(err)); }
    onChanged();
    setRemoving("");
  };
  const [query, setQuery] = useState("");
  const q = searchable(query);
  const shown = data.rows.filter((r) => [r.name, r.nameEn, r.dept, r.deptEn, r.employeeNo].some((v) => searchable(v).includes(q)));
  return (
    <div className="stack" style={{ maxWidth: 760 }}>
      <div className="card">
        <h2>{pick("社員を招待する", "Invite an employee")}</h2>
        <form className="form-inline" onSubmit={async (e) => {
          e.preventDefault(); setError("");
          try { setResult(await backend.invite(f)); setF({ email: "", name: "", department: "", employeeNo: "" }); } catch (err) { setError(say(err)); }
        }}>
          <label>{pick("氏名", "Name")}<input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
          <label>{pick("部署", "Department")}<input value={f.department} onChange={(e) => setF({ ...f, department: e.target.value })} /></label>
          <label>{t("employeeNo")}<input value={f.employeeNo} maxLength={30} onChange={(e) => setF({ ...f, employeeNo: e.target.value })} /></label>
          <label>{pick("メールアドレス", "Email")}<input required type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
          <div><button className="btn primary">{pick("招待メールを送る", "Send invitation")}</button></div>
        </form>
        {result && <p style={{ marginBottom: 0 }}>{result.emailed ? pick("招待メールを送りました。", "Invitation sent.") : pick("メールは送れませんでした。次のリンクを本人に伝えてください。", "Email could not be sent; share this link instead.")}<br /><code style={{ fontSize: 12, wordBreak: "break-all" }}>{result.link}</code></p>}
        {error && <p style={{ color: "var(--bad)", marginBottom: 0 }}>{error}</p>}
      </div>
      <div className="card">
        <h2>{pick("社員", "Employees")}<span className="muted" style={{ fontWeight: 500 }}>{data.rows.length}</span></h2>
        <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>{t("employeeNoHelp")}</p>
        <input type="search" className="member-search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("memberSearch")} aria-label={t("memberSearch")} />
        {q && <p className="muted" role="status" style={{ margin: "8px 0 0", fontSize: 13 }}>{shown.length ? `${shown.length}${t("people")}` : t("memberNone")}</p>}
        <table className="amounts"><tbody>
          {shown.map((r) => <tr key={r.userId}><td>{pick(r.name, r.nameEn)}</td><td className="muted">{pick(r.dept, r.deptEn)}</td><td>
            <input className="emp-no" defaultValue={r.employeeNo} placeholder={t("employeeNo")} maxLength={30} aria-label={`${pick(r.name, r.nameEn)} ${t("employeeNo")}`}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) e.currentTarget.blur(); }}
              onBlur={async (e) => {
                const input = e.currentTarget;
                if (cleanEmployeeNo(input.value) === r.employeeNo) { input.value = r.employeeNo; return; }
                try { await backend.setEmployeeNo(r.userId, input.value); input.value = cleanEmployeeNo(input.value); onChanged(); notify(t("saved")); }
                catch (err) { input.value = r.employeeNo; notify(say(err)); }
              }} />
          </td><td style={{ width: 1 }}><button className="btn ghost sm danger" style={{ whiteSpace: "nowrap" }} disabled={!!removing} aria-label={`${pick(r.name, r.nameEn)} ${t("removeGo")}`} onClick={() => remove(r)}>{t("removeGo")}</button></td></tr>)}
        </tbody></table>
      </div>
    </div>
  );
}
