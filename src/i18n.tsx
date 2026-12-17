// Japanese is the product language; English is kept for non-Japanese staff. Toggle in the header.
import { createContext, useContext, useState, type ReactNode } from "react";

export type Lang = "ja" | "en";

const D = {
  appName: ["宅建過去問ドリル", "Takken Drill"],
  tagline: ["社員の学習を見える化し、受験費用・合格奨励金を給与で支給", "See how employees study, and pay exam fees and pass bonuses with the salary."],
  demoBanner: ["デモ：架空の会社と社員です。操作はこのブラウザの中だけに保存されます", "Demo: a fictional company. Your changes stay in this browser"],
  resetDemo: ["デモを初期状態に戻す", "Reset demo"],
  signOut: ["ログアウト", "Sign out"],
  signInAs: ["デモにログイン", "Sign in to the demo"],
  email: ["メールアドレス", "Email"],
  password: ["パスワード", "Password"],
  signIn: ["ログイン", "Sign in"],
  // Admin nav
  navDashboard: ["学習状況と支給", "Study & awards"],
  navRules: ["支給ルール", "Award rules"],
  navExports: ["支給の履歴", "Payroll exports"],
  // KPIs
  kpiEmployees: ["対象社員", "Employees"],
  kpiPlanned: ["支給予定額", "Planned payouts"],
  kpiPlannedSub: ["承認待ち・承認済み", "pending + approved"],
  kpiSelfPay: ["自己負担に切り替え", "Switched to self-pay"],
  kpiSaved: ["会社負担の削減", "saved"],
  kpiPaid: ["給与で支給（出力済み）", "Exported to payroll"],
  kpiPaidSub: ["給与CSV", "payroll CSV"],
  people: ["人", " people"],
  // Checks
  checkTitle: ["判定のしかた", "How awards are proposed"],
  checkLead: ["直近8週の学習記録から、支給ルールで自動的に支給額の案を出します。学習時間が{h}時間以上で、正答率と1問の時間の組み合わせに問題がなければ「承認待ち」、問題を読まずに答えている・直前だけ急に増えたなどのパターンがあれば「要フォロー」になります。最後は担当者が確認して決めます。", "Each employee's last 8 weeks are checked against your award rules. At least {h} h of study with a normal accuracy/speed pattern is proposed for payment; answering without reading or a last-minute spike goes to follow-up. A person always makes the final decision."],
  needsFollow: ["要フォローの社員", "Needs follow-up"],
  // Grid
  colName: ["氏名・部署", "Name / Dept"],
  colTime: ["学習時間", "Study time"],
  colAcc: ["正答率", "Accuracy"],
  colText: ["テキスト", "Textbook"],
  textRead: ["テキストを読んだ章", "Textbook chapters read"],
  textShortNote: ["会社の条件（{n}章以上）に届いていないため、受験費用は0円になります。", "Below the company's minimum ({n} chapters), so the exam fee is 0."],
  colSpeed: ["1問の時間", "Sec / question"],
  colChecks: ["確認したこと", "Checks"],
  colAward: ["支給額", "Award"],
  colStatus: ["状況", "Status"],
  filterAll: ["すべて", "All"],
  filterFollow: ["要フォロー・自己負担", "Follow-up / self-pay"],
  filterPending: ["承認待ち", "Pending"],
  filterPaid: ["給与で支給", "Exported"],
  bulkApprove: ["選んだ社員を承認して給与CSVを出力", "Approve selected & export payroll CSV"],
  selected: ["人を選択中", " selected"],
  selectHint: ["左端のチェックで「承認待ち」の社員を選ぶと押せます。要フォロー・自己負担の社員は行を開いて1人ずつ判断します。", "Tick pending employees in the left column to use this. Open a row to decide on follow-up or self-pay cases one by one."],
  exporting: ["出力しています…", "Exporting…"],
  // Status
  st_proposed: ["承認待ち", "Pending"],
  st_follow_up: ["要フォロー", "Follow-up"],
  st_self_pay: ["自己負担", "Self-pay"],
  st_approved: ["承認済み", "Approved"],
  st_exported: ["給与で支給", "Exported"],
  // Detail
  predicted: ["予想得点", "Predicted score"],
  totalTime: ["累計学習時間", "Total study"],
  answered: ["解いた問題", "Answered"],
  medianSpeed: ["1問の時間（中央値）", "Median sec / question"],
  fastShare: ["10秒未満の解答", "Under 10 s"],
  weekly: ["直近8週の学習時間", "Study minutes, last 8 weeks"],
  checks: ["確認したこと", "Checks"],
  noChecks: ["気になる点はありません。", "Nothing stands out."],
  breakdown: ["支給の内訳", "Award breakdown"],
  examFee: ["受験費用", "Exam fee"],
  passBonus: ["合格奨励金", "Pass bonus"],
  total: ["合計", "Total"],
  proposalNote: ["支給ルールによる案です。承認するまで確定しません。", "Proposed by your award rules; nothing is final until approved."],
  confirmedOn: ["確定日", "Decided on"],
  examResult: ["試験結果", "Exam result"],
  er_pending: ["結果待ち", "Pending"],
  er_passed: ["合格", "Passed"],
  er_failed: ["不合格", "Failed"],
  approveExport: ["承認して給与CSVを出力", "Approve & export payroll CSV"],
  editAmount: ["金額を修正する", "Edit amount"],
  sendFollow: ["本人にフォローを送る", "Send follow-up"],
  approveAfterCheck: ["判定を確認のうえ承認する", "Approve after review"],
  confirmSelfPay: ["自己負担で確定する", "Confirm self-pay"],
  exportNow: ["給与CSVを出力", "Export payroll CSV"],
  editNote: ["修正の理由", "Reason for the change"],
  save: ["保存", "Save"],
  cancel: ["キャンセル", "Cancel"],
  sent: ["送りました", "Sent"],
  close: ["閉じる", "Close"],
  // Rules
  rulesTitle: ["支給ルール", "Award rules"],
  rulesLead: ["このルールで支給額の案を出します。担当者が金額を修正しても、ルールの上限を超えることはありません（サーバー側で確認します）。", "Awards are proposed under these rules. Even an edited amount can never exceed them; the server enforces the limits."],
  ruleExamFee: ["受験費用の支給額", "Exam-fee support"],
  ruleExamFeeWhen: ["受験費用を支給する社員", "Who gets the exam fee"],
  ruleAnyResult: ["真面目に学習した社員（合否を問わない）", "Employees who studied genuinely, pass or fail"],
  ruleOnlyPassed: ["真面目に学習し、合格した社員だけ", "Only employees who studied genuinely and passed"],
  rulePassBonus: ["合格奨励金", "Pass bonus"],
  ruleMinMinutes: ["期間内の最低学習時間（分）", "Minimum study minutes in the period"],
  ruleText: ["テキストを読んだ章数も、受験費用の条件にする", "Also require textbook chapters for the exam fee"],
  ruleTextHelp: ["オフのときは、テキストは自由に読める教材で、判定には入りません。2年目の社員などテキストを飛ばして過去問から入る人がいる会社はオフ、未経験の新人にまず全体を読ませたい会社はオンがおすすめです。読んだ章は、社員アプリの「テキスト」から開いて、章の最後の確認問題まで進むと記録されます。", "When off, the textbook is free to read and not judged. Leave it off if some employees (e.g. second-years) skip straight to past questions; turn it on if you want new hires to read it through first. A chapter is recorded when the employee opens it from the app's Text tab and reaches the true/false check at the end."],
  ruleMinText: ["読んだ章数の下限（全45章）", "Minimum chapters read (of 45)"],
  saved: ["保存しました", "Saved"],
  // Exports
  exTitle: ["支給の履歴", "Payroll exports"],
  exLead: ["承認した支給は給与CSVとして出力し、給与システムに取り込んで給与と一緒に支給します（給与として課税される場合があります）。出力したCSVはここからもう一度ダウンロードできます。", "Approved awards are exported as a payroll CSV and paid with the salary (they may be taxed as salary). Download any export again here."],
  exEmpty: ["まだ出力していません。", "Nothing exported yet."],
  exDownload: ["CSVをダウンロード", "Download CSV"],
  // Employee
  navStudy: ["学習", "Study"],
  navAward: ["受験費用・奨励金", "My award"],
  consentTitle: ["学習データの共有について", "Sharing your study data"],
  consentBody: ["このアプリで解いた問題・正誤・解答にかかった時間と、読んだテキストの章は、会社の担当者に共有されます。会社はこれをもとに、受験費用の支給と合格奨励金を決めます。会社の支給ルールで学習の様子を確かめ、最終的には担当者が確認して決めます。", "The questions you answer, whether they were right, how long each took, and the textbook chapters you read are shared with your employer. The company uses this to decide exam-fee support and pass bonuses, checked against its award rules; a person at your company makes the final decision."],
  consentAgree: ["同意して始める", "Agree and start"],
} satisfies Record<string, [string, string]>;

export type Key = keyof typeof D;

const Ctx = createContext<{ lang: Lang; setLang: (l: Lang) => void }>({ lang: "ja", setLang: () => {} });

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => {
    try { return (localStorage.getItem("tdb-lang") as Lang) || (navigator.language.startsWith("ja") ? "ja" : "en"); } catch { return "ja"; }
  });
  const setLang = (l: Lang) => { setLangState(l); try { localStorage.setItem("tdb-lang", l); } catch { /* ignore */ } };
  return <Ctx.Provider value={{ lang, setLang }}>{children}</Ctx.Provider>;
}

export function useI18n() {
  const { lang, setLang } = useContext(Ctx);
  const t = (k: Key) => D[k][lang === "ja" ? 0 : 1];
  // Pick between a Japanese and an English value (data fields such as name / nameEn)
  const pick = <T,>(ja: T, en: T) => (lang === "ja" ? ja : en);
  const yen = (n: number) => (lang === "ja" ? `${n.toLocaleString("ja-JP")}円` : `¥${n.toLocaleString("en-US")}`);
  return { lang, setLang, t, pick, yen };
}
