import { useState } from "react";
import { TEXT_CHAPTERS, type AwardRules } from "@core/award.ts";
import { PAY_METHODS, payMethodOf } from "@core/payout.ts";
import { useI18n } from "../../i18n";
import type { Backend } from "../../lib/types";

export default function RulesPage({ backend, rules, onSaved }: { backend: Backend; rules: AwardRules; onSaved: () => void }) {
  const { t } = useI18n();
  const [r, setR] = useState(rules);
  const num = (k: keyof AwardRules, label: string, max?: number) => (
    <label className="field">
      <span>{label}</span>
      <input type="number" min={k === "minTextChapters" ? 1 : 0} max={max} value={r[k] as number}
        onChange={(e) => setR({ ...r, [k]: Math.min(max ?? Infinity, Math.max(k === "minTextChapters" ? 1 : 0, Number(e.target.value))) })} />
    </label>
  );
  return (
    <div className="card" style={{ maxWidth: 640 }}>
      <h2>{t("rulesTitle")}</h2>
      <p className="muted" style={{ marginTop: 0 }}>{t("rulesLead")}</p>
      <form onSubmit={async (e) => { e.preventDefault(); await backend.saveRules(r); onSaved(); }}>
        {num("examFee", `${t("ruleExamFee")}（JPY）`)}
        <fieldset className="field" style={{ border: 0, padding: 0, margin: "0 0 14px" }}>
          <span>{t("ruleExamFeeWhen")}</span>
          {([[false, t("ruleAnyResult")], [true, t("ruleOnlyPassed")]] as const).map(([v, label]) => (
            <label key={String(v)} className="radio-row">
              <input type="radio" name="examFeeOnlyIfPassed" checked={!!r.examFeeOnlyIfPassed === v} onChange={() => setR({ ...r, examFeeOnlyIfPassed: v })} />
              {label}
            </label>
          ))}
        </fieldset>
        {num("passBonus", `${t("rulePassBonus")}（JPY）`)}
        {num("minMinutes", t("ruleMinMinutes"))}
        <label className="radio-row" style={{ marginBottom: 6 }}>
          <input type="checkbox" checked={(r.minTextChapters ?? 0) > 0}
            onChange={(e) => setR({ ...r, minTextChapters: e.target.checked ? 10 : 0 })} />
          <b>{t("ruleText")}</b>
        </label>
        <p className="muted" style={{ margin: "0 0 12px", fontSize: 13 }}>{t("ruleTextHelp")}</p>
        {(r.minTextChapters ?? 0) > 0 && num("minTextChapters", t("ruleMinText"), TEXT_CHAPTERS)}
        <fieldset className="field pay-methods">
          <legend>{t("payTitle")}</legend>
          <p className="muted">{t("payLead")}</p>
          {PAY_METHODS.map((m) => (
            <label key={m} className="radio-row">
              <input type="radio" name="payMethod" checked={payMethodOf(r.payMethod) === m} onChange={() => setR({ ...r, payMethod: m })} />
              <div><b>{t(`pm_${m}`)}</b><div className="muted">{t(`pmHelp_${m}`)}</div></div>
            </label>
          ))}
          <p className="muted">{t("payTax")}</p>
        </fieldset>
        <button className="btn primary" type="submit">{t("save")}</button>
      </form>
    </div>
  );
}
