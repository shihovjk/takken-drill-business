// Live backend: Supabase Auth + Postgres (row-level security) + Edge Functions.
// Reads go straight to the database where RLS allows; award decisions and invitations go
// through an Edge Function.
import { createClient } from "@supabase/supabase-js";
import { DEFAULT_RULES, type AwardRules } from "@core/award.ts";
import type { Billing, Overview } from "@core/billing.ts";
import { cleanEmployeeNo, payMethodOf, type CsvFile } from "@core/payout.ts";
import type { Attempt } from "@core/metrics.ts";
import { download } from "./download";
import type { Award, Backend, EmployeeRow, ExportRecord, MyView, Role, Session } from "./types";

type AwardDb = {
  id: string; status: Award["status"]; exam_fee: number; pass_bonus: number; currency: string; flags: Award["flags"];
  edited_note: string | null; confirmed_at: string; export_id: string | null; pay_method: string | null;
};

const toAward = (a: AwardDb): Award => ({
  id: a.id, status: a.status, examFee: a.exam_fee, passBonus: a.pass_bonus, currency: a.currency, flags: a.flags,
  editedNote: a.edited_note, confirmedAt: a.confirmed_at, exportId: a.export_id,
  payMethod: a.pay_method ? payMethodOf(a.pay_method) : null,
});

// Coming back from Google: which sign-in was chosen before leaving, and whether Google said no.
// Read at load, before supabase-js takes the hash away.
const TARGET = "tdb-sign-in";
type Target = Role | "invited" | "operator";
const target = (() => {
  try { const v = sessionStorage.getItem(TARGET); sessionStorage.removeItem(TARGET); return v as Target | null; } catch { return null; }
})();
const refused = [location.hash.slice(1), location.search].some((s) => new URLSearchParams(s).has("error"));
const inviteToken = () => new URLSearchParams(location.search).get("invite");

export async function createLiveBackend(url: string, key: string): Promise<Backend> {
  const sb = createClient(url, key);
  let me: { userId: string; companyId: string; role: "admin" | "employee" } | null = null;

  async function fn<T = Record<string, unknown>>(name: string, body: Record<string, unknown> = {}): Promise<T> {
    const { data, error } = await sb.functions.invoke(name, { body });
    if (error) {
      // Surface the function's own error message when there is one
      // (a network or CORS failure has no Response here)
      const ctx = (error as { context?: unknown }).context;
      const msg = ctx instanceof Response ? await ctx.json().then((j) => j.error).catch(() => null) : null;
      throw new Error(msg || error.message);
    }
    return data as T;
  }

  const leave = async () => { await sb.auth.signOut({ scope: "local" }); me = null; };

  async function enter(role: Role | null): Promise<Session> {
    const s = await loadSession();
    if (!s || (role && s.role !== role)) { await leave(); throw new Error(s ? "wrong role" : "not a member"); }
    return s;
  }
  let problem: string | null = target && refused ? "google" : null;

  async function loadSession(): Promise<Session | null> {
    const { data: { user } } = await sb.auth.getUser();
    if (!user) { me = null; return null; }
    // Joining through an invitation link (?invite=token)
    const invite = inviteToken();
    let inviteFailed = "";
    if (invite) {
      await fn("invite", { action: "accept", token: invite }).catch((e) => { inviteFailed = e.message; });
      // Keep the invitation in the address, so they can sign in again with the right account
      if (inviteFailed.includes("another email")) { await leave(); throw new Error("wrong account"); }
      if (!inviteFailed || inviteFailed.includes("not found")) history.replaceState(null, "", location.pathname);
    }
    const { data: m } = await sb.from("company_members").select("company_id, role, display_name, companies(name)").eq("user_id", user.id).limit(1).maybeSingle();
    if (!m) {
      me = null;
      if (inviteFailed) { await leave(); throw new Error(inviteFailed.includes("not found") ? "invite expired" : inviteFailed); }
      return null;
    }
    me = { userId: user.id, companyId: m.company_id, role: m.role };
    const company = m.companies as unknown as { name: string };
    return { userId: user.id, role: m.role, name: m.display_name, nameEn: m.display_name, companyName: company.name, companyNameEn: company.name };
  }

  // employees() and exports() are requested together; they share one dashboard call
  let dashP: Promise<{ rows: EmployeeRow[]; exports: ExportRecord[] }> | null = null;
  async function dashboard() {
    const d = await fn<{ rows: (Omit<EmployeeRow, "award" | "nameEn" | "deptEn"> & { award: AwardDb | null })[]; exports: ExportRecord[] }>("dashboard");
    return { exports: d.exports, rows: d.rows.map((r) => ({ ...r, nameEn: r.name, deptEn: r.dept, award: r.award && toAward(r.award) })) };
  }

  async function myAttempts(): Promise<Attempt[]> {
    const out: Attempt[] = [];
    const since = new Date(Date.now() - 8 * 7 * 86_400_000).toISOString();
    for (let page = 0; ; page++) {
      const { data } = await sb.from("attempts").select("question_id, category, correct, ms, mode, answered_at").eq("user_id", me!.userId).gte("answered_at", since).order("id").range(page * 1000, page * 1000 + 999);
      out.push(...((data ?? []) as Attempt[]));
      if (!data || data.length < 1000) return out;
    }
  }

  return {
    mode: "live",
    async session() {
      try {
        const { data } = await sb.auth.getSession();
        const back = data.session && target && target !== "operator";
        return back ? await enter(target === "invited" ? null : target) : await loadSession();
      } catch (e) { problem = e instanceof Error ? e.message : String(e); return null; }
    },
    enter,
    arrival: () => ({ problem, role: target === "admin" || target === "employee" ? target : null, invited: !!inviteToken() }),
    sampleEmail: () => null,
    async signInWithGoogle(to) {
      try { sessionStorage.setItem(TARGET, to); } catch { /* the role is then not checked on the way back */ }
      const invite = inviteToken();
      const query = to === "operator" ? "?operator" : invite ? `?invite=${encodeURIComponent(invite)}` : "";
      // Keep the slash: without it the address misses the allowed https://biz.takken-drill.com/** and Google returns to takken-drill.com
      const { error } = await sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: `${location.origin}/${query}`, queryParams: { prompt: "select_account" } } });
      if (error) throw new Error(error.message);
    },
    async sendCode(email) { await fn("login-code", { email }); },
    async verifyCode(email, code) {
      const token = code.normalize("NFKC").replace(/\D/g, ""); // full-width digits and spaces are fine
      const { error } = await sb.auth.verifyOtp({ email: email.toLowerCase(), token, type: "email" });
      if (error) throw new Error(error.status === 429 ? "wait" : error.status && error.status < 500 ? "bad code" : error.message);
    },
    async signOut() { await sb.auth.signOut({ scope: "local" }); me = null; },

    async employees() { dashP = dashboard(); return (await dashP).rows; },
    async exports() { return (await (dashP ??= dashboard())).exports; },
    async rules() {
      const { data } = await sb.from("companies").select("rules").eq("id", me!.companyId).single();
      return { ...DEFAULT_RULES, ...(data?.rules as AwardRules) };
    },
    async saveRules(r) {
      const { error } = await sb.from("companies").update({ rules: r }).eq("id", me!.companyId);
      if (error) throw new Error(error.message);
    },
    async invite(i) { return fn("invite", { action: "create", ...i }); },
    async confirm(ids, edit) { await fn("awards", { action: "confirm", ids, edit }); },
    async setSelfPay(ids) { await fn("awards", { action: "self_pay", ids }); },
    async setExamResult(id, result) { await fn("awards", { action: "exam_result", id, result }); },
    async removeEmployee(id) { await fn("invite", { action: "remove", id }); },
    async setEmployeeNo(id, no) {
      const { error } = await sb.from("company_members").update({ employee_no: cleanEmployeeNo(no) || null }).eq("company_id", me!.companyId).eq("user_id", id);
      if (error) throw new Error(error.code === "23505" ? "employee number already used" : error.message);
    },
    async sendFollowUp(id, message) { await fn("awards", { action: "follow_up", id, message }); },
    async exportCsv(ids) { download((await fn<{ file: CsvFile }>("awards", { action: "export", ids })).file); },
    async downloadCsv(exportId) { download((await fn<{ file: CsvFile }>("awards", { action: "csv", exportId })).file); },

    async billing() { return fn<Billing>("biz-billing", { action: "status" }); },
    async startBilling(method) { return (await fn<{ url: string | null }>("biz-billing", { action: "start", method })).url; },
    async billingPortal() { return (await fn<{ url: string }>("biz-billing", { action: "portal" })).url; },

    async overview() {
      const { data } = await sb.auth.getSession();
      if (!data.session) throw new Error("login");
      return fn<Overview>("operator");
    },

    async me(): Promise<MyView> {
      const [{ data: consent }, attempts, { data: award }, { data: messages }, { data: reads }] = await Promise.all([
        sb.from("consents").select("agreed_at").eq("user_id", me!.userId).eq("company_id", me!.companyId).maybeSingle(),
        myAttempts(),
        sb.from("awards").select("*").eq("user_id", me!.userId).order("updated_at", { ascending: false }).limit(1).maybeSingle(),
        sb.from("messages").select("body, created_at").eq("user_id", me!.userId).order("created_at", { ascending: false }).limit(5),
        sb.from("text_reads").select("chapter, title, seconds, read_at").eq("user_id", me!.userId).eq("company_id", me!.companyId).order("read_at"),
      ]);
      return {
        messages: (messages ?? []).map((m) => ({ body: m.body, createdAt: m.created_at })),
        consented: !!consent, attempts,
        textChapters: reads?.length ?? 0,
        textReads: (reads ?? []).map((r) => ({ chapter: r.chapter, title: r.title, seconds: r.seconds, readAt: r.read_at })),
        award: award && toAward(award as AwardDb),
      };
    },
    async consent() {
      const { error } = await sb.from("consents").insert({ company_id: me!.companyId, user_id: me!.userId, version: "2026-12" });
      if (error) throw new Error(error.message);
    },
    async recordAttempt(a) {
      await sb.from("attempts").insert({ question_id: a.question_id, category: a.category, correct: a.correct, ms: a.ms, mode: a.mode, choice: a.choice ?? 0, company_id: me!.companyId, user_id: me!.userId });
    },
    async recordTextRead(r) {
      // The first read of a chapter counts; reading it again changes nothing
      await sb.from("text_reads").upsert({ company_id: me!.companyId, user_id: me!.userId, chapter: r.chapter, title: r.title.slice(0, 200), seconds: Math.round(r.seconds) },
        { onConflict: "company_id,user_id,chapter", ignoreDuplicates: true });
    },
  };
}
