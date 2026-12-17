// Reading the study log and turning it into each employee's figures and award proposal.
// dashboard shows the proposals; awards recomputes them before saving a decision.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { DEFAULT_RULES, type AwardRules } from "./core/award.ts";
import { type Attempt, computeMetrics, type Metrics } from "./core/metrics.ts";
import { propose, type Proposal } from "./core/signals.ts";

export const WEEKS = 8;

// One award per employee per calendar year (study Jan-Oct, exam in October, awards Nov-Dec)
export const currentCycle = () => String(new Date(Date.now() + 9 * 3_600_000).getUTCFullYear());

export async function companyRules(db: SupabaseClient, companyId: string): Promise<AwardRules> {
  const { data } = await db.from("companies").select("rules").eq("id", companyId).single();
  return { ...DEFAULT_RULES, ...data?.rules };
}

export type Study = { metrics: Metrics; textChapters: number; examResult: string; proposal: Proposal };

// Figures and proposal for the given employees (all employees of the company when userIds is omitted)
export async function studyOf(db: SupabaseClient, companyId: string, rules: AwardRules, userIds?: string[]): Promise<Map<string, Study>> {
  const now = Date.now();
  const since = new Date(now - WEEKS * 7 * 86_400_000).toISOString();
  let members = db.from("company_members").select("user_id, exam_result").eq("company_id", companyId).eq("role", "employee");
  let reads = db.from("text_reads").select("user_id").eq("company_id", companyId);
  if (userIds) { members = members.in("user_id", userIds); reads = reads.in("user_id", userIds); }
  const [{ data: people }, { data: readRows }] = await Promise.all([members, reads.limit(100_000)]);
  const chapters = new Map<string, number>();
  for (const r of readRows ?? []) chapters.set(r.user_id, (chapters.get(r.user_id) ?? 0) + 1);

  // All answers in the window, paged (PostgREST returns 1000 rows at a time)
  const byUser = new Map<string, Attempt[]>();
  for (let page = 0; ; page++) {
    let q = db.from("attempts").select("user_id, question_id, category, correct, ms, mode, answered_at").eq("company_id", companyId).gte("answered_at", since);
    if (userIds) q = q.in("user_id", userIds);
    const { data, error } = await q.order("id").range(page * 1000, page * 1000 + 999);
    if (error) throw error;
    for (const a of data ?? []) (byUser.get(a.user_id) ?? byUser.set(a.user_id, []).get(a.user_id)!).push(a as Attempt);
    if (!data || data.length < 1000) break;
  }

  const out = new Map<string, Study>();
  for (const m of people ?? []) {
    const metrics = computeMetrics(byUser.get(m.user_id) ?? [], now, WEEKS);
    const textChapters = chapters.get(m.user_id) ?? 0;
    const passed = m.exam_result === "passed" ? true : m.exam_result === "failed" ? false : null;
    out.set(m.user_id, { metrics, textChapters, examResult: m.exam_result, proposal: propose(metrics, rules, passed, textChapters) });
  }
  return out;
}
