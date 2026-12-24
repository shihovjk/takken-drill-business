// Admin decisions on awards. The proposal is recomputed here from the study log, never taken from the browser.
//   confirm     { ids, edit? }  : approve the proposed amount (or an edited one, clamped to the rules)
//   self_pay    { ids }         : confirm that the employee pays the exam fee themselves
//   export      { ids }         : put approved awards in a payment CSV, for the company's payment method (payout.ts)
//   csv         { exportId }    : the CSV of an earlier export, again
//   exam_result { id, result }  : record pass / fail (the pass bonus depends on it)
//   follow_up   { id, message } : send a message to the employee
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { clampAward } from "../_shared/core/award.ts";
import { payCsv, payMethodOf } from "../_shared/core/payout.ts";
import { caller, HttpError, ids, serve } from "../_shared/http.ts";
import { companyRules, currentCycle, studyOf } from "../_shared/study.ts";

serve(async (req, body, db) => {
  const me = await caller(req, db, "admin");
  const now = new Date().toISOString();
  const cycle = currentCycle();

  // Employees in the list who have no decision yet this year
  async function undecided(list: string[]) {
    const { data } = await db.from("awards").select("user_id").eq("company_id", me.companyId).eq("cycle", cycle).in("user_id", list);
    const done = new Set((data ?? []).map((a) => a.user_id));
    return list.filter((u) => !done.has(u));
  }

  switch (body.action) {
    case "confirm": {
      const edit = body.edit as { examFee: number; passBonus: number; note?: string } | undefined;
      const rules = await companyRules(db, me.companyId);
      const study = await studyOf(db, me.companyId, rules, await undecided(ids(body.ids)));
      const rows = [];
      for (const [userId, s] of study) {
        // Without an edit only a plain proposal can be approved; a follow-up needs the admin to look and set the amount
        if (!edit && s.proposal.status !== "proposed") continue;
        const passed = s.examResult === "passed" ? true : s.examResult === "failed" ? false : null;
        const amt = edit ? clampAward(edit, rules, passed, s.textChapters) : s.proposal;
        rows.push({
          company_id: me.companyId, user_id: userId, cycle, exam_fee: amt.examFee, pass_bonus: amt.passBonus, currency: rules.currency,
          status: amt.examFee + amt.passBonus > 0 ? "approved" : "self_pay", flags: s.proposal.flags,
          edited_note: edit ? String(edit.note ?? "").slice(0, 500) || null : null, confirmed_by: me.userId, confirmed_at: now, updated_at: now,
        });
      }
      if (rows.length) await must(db.from("awards").insert(rows));
      return { confirmed: rows.length };
    }
    case "self_pay": {
      const rules = await companyRules(db, me.companyId);
      const study = await studyOf(db, me.companyId, rules, await undecided(ids(body.ids)));
      const rows = [...study].map(([userId, s]) => ({
        company_id: me.companyId, user_id: userId, cycle, exam_fee: 0, pass_bonus: 0, currency: rules.currency, status: "self_pay",
        flags: s.proposal.flags, confirmed_by: me.userId, confirmed_at: now, updated_at: now,
      }));
      if (rows.length) await must(db.from("awards").insert(rows));
      return { updated: rows.length };
    }
    case "export": {
      const { data: approved } = await db.from("awards").select("id, exam_fee, pass_bonus")
        .eq("company_id", me.companyId).in("user_id", ids(body.ids)).eq("status", "approved");
      if (!approved?.length) throw new HttpError(400, "nothing approved to export");
      const method = payMethodOf((await companyRules(db, me.companyId)).payMethod);
      const total = approved.reduce((s, a) => s + a.exam_fee + a.pass_bonus, 0);
      const exp = await must(db.from("award_exports").insert({ company_id: me.companyId, method, total, count: approved.length, created_by: me.userId }).select("id").single());
      // Only awards still approved move into this export, so a double click cannot export anyone twice
      const moved = await must(db.from("awards").update({ status: "exported", pay_method: method, export_id: exp.id, updated_at: now })
        .in("id", approved.map((a) => a.id)).eq("status", "approved").select("id, exam_fee, pass_bonus"));
      if (moved.length !== approved.length) {
        const t = moved.reduce((s: number, a: { exam_fee: number; pass_bonus: number }) => s + a.exam_fee + a.pass_bonus, 0);
        await db.from("award_exports").update({ total: t, count: moved.length }).eq("id", exp.id);
      }
      if (!moved.length) throw new HttpError(409, "already exported");
      return { exportId: exp.id, file: await csv(db, me.companyId, exp.id) };
    }
    case "csv":
      return { file: await csv(db, me.companyId, String(body.exportId ?? "")) };
    case "exam_result": {
      if (!["pending", "passed", "failed"].includes(String(body.result))) throw new HttpError(400, "result");
      await db.from("company_members").update({ exam_result: body.result }).eq("company_id", me.companyId).eq("user_id", String(body.id));
      return {};
    }
    case "follow_up": {
      const message = String(body.message ?? "").trim().slice(0, 2000);
      if (!message) throw new HttpError(400, "message");
      await db.from("messages").insert({ company_id: me.companyId, user_id: String(body.id), sender_id: me.userId, body: message });
      return {};
    }
    default:
      throw new HttpError(400, "action");
  }
});

// deno-lint-ignore no-explicit-any
async function must(q: PromiseLike<{ data: any; error: { message: string } | null }>) {
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return data;
}

// One line per employee, for the payroll software or whoever makes the payment
async function csv(db: SupabaseClient, companyId: string, exportId: string) {
  const { data: exp } = await db.from("award_exports").select("created_at, method").eq("id", exportId).eq("company_id", companyId).maybeSingle();
  if (!exp) throw new HttpError(404, "export not found");
  const awards = await must(db.from("awards").select("user_id, exam_fee, pass_bonus, left_name, left_department, left_employee_no").eq("export_id", exportId)) as
    { user_id: string; exam_fee: number; pass_bonus: number; left_name: string | null; left_department: string | null; left_employee_no: string | null }[];
  const members = await must(db.from("company_members").select("user_id, display_name, department, employee_no").eq("company_id", companyId)
    .in("user_id", awards.map((a) => a.user_id))) as { user_id: string; display_name: string; department: string | null; employee_no: string | null }[];
  const who = new Map(members.map((m) => [m.user_id, m]));
  const day = new Date(new Date(exp.created_at).getTime() + 9 * 3_600_000).toISOString().slice(0, 10);
  return payCsv(payMethodOf(exp.method), day, awards.map((a) => {
    // Someone who has left is no longer a member; their details were copied onto the award
    const m = who.get(a.user_id) ?? { employee_no: a.left_employee_no, display_name: a.left_name, department: a.left_department };
    return { employeeNo: m.employee_no ?? "", name: m.display_name ?? "", dept: m.department ?? "", examFee: a.exam_fee, passBonus: a.pass_bonus };
  }));
}
