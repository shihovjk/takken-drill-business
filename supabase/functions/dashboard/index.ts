// Everything the admin screen needs in one call: each employee's accuracy and speed figures, the
// award the rules propose (computed with the same shared code the browser uses), any decision
// already made, and the payment CSVs exported.
import { caller, serve } from "../_shared/http.ts";
import { companyRules, currentCycle, studyOf } from "../_shared/study.ts";

serve(async (req, _body, db) => {
  const me = await caller(req, db, "admin");
  const rules = await companyRules(db, me.companyId);
  const [{ data: members }, { data: awards }, { data: exports }, study] = await Promise.all([
    db.from("company_members").select("user_id, display_name, department, employee_no, exam_result").eq("company_id", me.companyId).eq("role", "employee").order("joined_at"),
    db.from("awards").select("*").eq("company_id", me.companyId).eq("cycle", currentCycle()),
    db.from("award_exports").select("id, created_at, method, total, count").eq("company_id", me.companyId).order("created_at", { ascending: false }).limit(50),
    studyOf(db, me.companyId, rules),
  ]);
  const award = new Map((awards ?? []).map((a) => [a.user_id, a]));
  return {
    rows: (members ?? []).map((m) => {
      const s = study.get(m.user_id)!;
      return {
        userId: m.user_id, name: m.display_name, dept: m.department ?? "", employeeNo: m.employee_no ?? "", examResult: m.exam_result,
        metrics: s.metrics, textChapters: s.textChapters, proposal: s.proposal, award: award.get(m.user_id) ?? null,
      };
    }),
    exports: (exports ?? []).map((e) => ({ id: e.id, at: e.created_at, method: e.method, total: e.total, count: e.count })),
  };
});
