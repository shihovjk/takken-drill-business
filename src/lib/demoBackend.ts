// Offline demo: runs entirely in the browser from src/data/demo.json, with changes kept in localStorage.
// It shows the screens without Supabase. Proposals come from the same rules (signals.ts propose) as the
// live backend, and the payment CSV is made here in the browser.
import { clampAward, DEFAULT_RULES, TEXT_CHAPTERS, type AwardRules } from "@core/award.ts";
import { toCompanyRow, UNIT_AMOUNT, type BillingMethod, type StripeSubscription } from "@core/billing.ts";
import type { CategoryId } from "@core/exam.ts";
import { type Attempt, computeMetrics } from "@core/metrics.ts";
import { cleanEmployeeNo, payCsv, payMethodOf } from "@core/payout.ts";
import { propose } from "@core/signals.ts";
import questions from "../data/questions.json";
import { download } from "./download";
import type { Award, Backend, EmployeeRow, ExamResult, ExportRecord, MyView, Session, TextRead } from "./types";

type Row = [number, number, number, number];
type DemoData = {
  company: { name: string; nameEn: string; rules: AwardRules };
  members: { key: string; name: string; nameEn: string; dept: string; deptEn: string; role: "admin" | "employee"; examResult: ExamResult; paidLastCycle?: boolean }[];
  attempts: Record<string, Row[]>;
};

type State = {
  v: 2;
  user: string | null;
  rules: AwardRules;
  awards: Record<string, Award>;
  exports: ExportRecord[];
  consents: Record<string, boolean>;
  examResults: Record<string, ExamResult>;
  extra: Record<string, Attempt[]>; // answers given in this browser
  followUps: Record<string, string>;
  textReads: Record<string, TextRead[]>; // chapters read in this browser
  removed?: string[]; // employees removed in this browser
  billing?: { method: BillingMethod; at: string }; // a pretend contract; nothing is charged
  employeeNos?: Record<string, string>; // employee numbers changed in this browser
};

const KEY = "tdb-demo-v2";
const LOADED_AT = Date.now();
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const qs = questions as { id: string; category: CategoryId }[];

export async function createDemoBackend(): Promise<Backend> {
  const data = (await import("../data/demo.json")).default as unknown as DemoData;
  const employees = data.members.filter((m) => m.role === "employee");
  const emailOf = (k: string) => `${k}@mirai.example`; // admin@, e01@ ... e25@
  const memberOf = (k: string) => data.members.find((m) => m.key === k)!;

  let st: State;
  const attemptsOf = (k: string): Attempt[] => [
    ...(data.attempts[k] || []).map(([q, ok, ms, minAgo]) => ({
      question_id: qs[q].id, category: qs[q].category, correct: !!ok, ms,
      answered_at: new Date(LOADED_AT - minAgo * 60_000).toISOString(),
    })),
    ...(st.extra[k] || []),
  ];
  // Fictional people: chapters read before the demo, roughly in step with their study time, plus any read here
  const textChaptersOf = (k: string) => {
    const before = Math.min(TEXT_CHAPTERS, Math.floor(computeMetrics(attemptsOf(k)).minutes / 45));
    return Math.min(TEXT_CHAPTERS, before + (st.textReads[k]?.length ?? 0));
  };
  const passedOf = (k: string) => (st.examResults[k] === "passed" ? true : st.examResults[k] === "failed" ? false : null);
  const proposalOf = (k: string) => propose(computeMetrics(attemptsOf(k)), st.rules, passedOf(k), textChaptersOf(k));

  const decide = (k: string, examFee: number, passBonus: number, note: string | null): Award => ({
    id: crypto.randomUUID(), status: examFee + passBonus > 0 ? "approved" : "self_pay", examFee, passBonus,
    currency: st.rules.currency, flags: proposalOf(k).flags, editedNote: note, confirmedAt: new Date().toISOString(), exportId: null, payMethod: null,
  });

  // Fictional numbers 1001, 1002, ... unless changed in this browser
  const employeeNoOf = (k: string) => st.employeeNos?.[k] ?? String(1001 + employees.findIndex((m) => m.key === k));

  function csvOf(exportId: string) {
    const exp = st.exports.find((e) => e.id === exportId)!;
    return payCsv(payMethodOf(exp.method), exp.at.slice(0, 10), Object.entries(st.awards).filter(([, a]) => a.exportId === exportId).map(([k, a]) => {
      const m = memberOf(k);
      return { employeeNo: employeeNoOf(k), name: m.name, dept: m.dept, examFee: a.examFee, passBonus: a.passBonus };
    }));
  }

  const fresh = (): State => {
    st = {
      v: 2, user: null, rules: { ...DEFAULT_RULES, ...data.company.rules }, awards: {}, exports: [],
      consents: Object.fromEntries(employees.map((m) => [m.key, m.key !== "e02"])), // e02 shows the consent screen once
      examResults: Object.fromEntries(employees.map((m) => [m.key, m.examResult])),
      extra: {}, followUps: {}, textReads: {},
    };
    // Paid earlier this year (shows in the export history before anything is clicked)
    const early = employees.filter((m) => m.paidLastCycle);
    if (early.length) {
      const id = "demo-export-0";
      early.forEach((m) => {
        const p = proposalOf(m.key);
        st.awards[m.key] = { ...decide(m.key, p.examFee, p.passBonus, null), status: "exported", confirmedAt: ago(9), exportId: id, payMethod: "payroll" };
      });
      st.exports.push({ id, at: ago(9), method: "payroll", total: early.reduce((t, m) => t + st.awards[m.key].examFee + st.awards[m.key].passBonus, 0), count: early.length });
    }
    return st;
  };

  try { st = JSON.parse(localStorage.getItem(KEY) || "null"); } catch { /* fall through */ }
  st = st! && st.v === 2 ? st : fresh();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch { /* private mode: keep in memory */ } };

  const row = (k: string): EmployeeRow => {
    const m = memberOf(k);
    return {
      userId: k, name: m.name, nameEn: m.nameEn, dept: m.dept, deptEn: m.deptEn, employeeNo: employeeNoOf(k), examResult: st.examResults[k],
      metrics: computeMetrics(attemptsOf(k)), textChapters: textChaptersOf(k), proposal: proposalOf(k), award: st.awards[k] || null,
    };
  };

  const current = () => employees.filter((m) => !st.removed?.includes(m.key));

  let sampleLogin = "";
  const session = (): Session | null => {
    if (!st.user) return null;
    const m = memberOf(st.user);
    return { userId: m.key, role: m.role, name: m.name, nameEn: m.nameEn, companyName: data.company.name, companyNameEn: data.company.nameEn };
  };

  return {
    mode: "demo",
    async session() { return session(); },
    sampleEmail: (role) => emailOf(role === "admin" ? "admin" : "e02"),
    // Fictional people, so the email address alone signs in
    async signInWithGoogle() {},
    async sendCode(email) { sampleLogin = email.trim().toLowerCase(); },
    async verifyCode() {},
    async enter(role) {
      const m = data.members.find((x) => emailOf(x.key) === sampleLogin);
      if (!m || st.removed?.includes(m.key)) throw new Error("not a member");
      if (role && m.role !== role) throw new Error("wrong role");
      st.user = m.key; save();
      return session()!;
    },
    arrival: () => ({ problem: null, role: null, invited: false }),
    async signOut() { st.user = null; save(); },

    async employees() { return current().map((m) => row(m.key)); },
    async exports() { return st.exports.map((e) => ({ ...e, method: payMethodOf(e.method) })); },
    async rules() { return st.rules; },
    async saveRules(r) { st.rules = r; save(); },
    async confirm(ids, edit) {
      ids.forEach((k) => {
        if (st.awards[k]) return;
        const p = proposalOf(k);
        if (edit) {
          const c = clampAward({ examFee: edit.examFee, passBonus: edit.passBonus }, st.rules, passedOf(k), textChaptersOf(k));
          st.awards[k] = decide(k, c.examFee, c.passBonus, edit.note || null);
        } else if (p.status === "proposed") st.awards[k] = decide(k, p.examFee, p.passBonus, null);
      });
      save();
    },
    async setSelfPay(ids) {
      ids.forEach((k) => { if (!st.awards[k]) st.awards[k] = decide(k, 0, 0, null); });
      save();
    },
    async exportCsv(ids) {
      const ready = ids.filter((k) => st.awards[k]?.status === "approved");
      if (!ready.length) throw new Error("nothing approved to export");
      await wait(400);
      const id = `demo-export-${st.exports.length}`;
      const method = payMethodOf(st.rules.payMethod);
      ready.forEach((k) => Object.assign(st.awards[k], { status: "exported", exportId: id, payMethod: method }));
      st.exports.unshift({ id, at: new Date().toISOString(), method, total: ready.reduce((t, k) => t + st.awards[k].examFee + st.awards[k].passBonus, 0), count: ready.length });
      save();
      download(csvOf(id));
    },
    async downloadCsv(id) { download(csvOf(id)); },
    async removeEmployee(k) {
      if (st.awards[k]?.status === "approved") throw new Error("unpaid award");
      (st.removed ??= []).push(k);
      delete st.extra[k]; delete st.textReads[k]; delete st.followUps[k];
      save();
    },
    async setEmployeeNo(k, no) {
      const n = cleanEmployeeNo(no);
      if (n && current().some((m) => m.key !== k && employeeNoOf(m.key) === n)) throw new Error("employee number already used");
      (st.employeeNos ??= {})[k] = n;
      save();
    },
    async sendFollowUp(k, msg) { st.followUps[k] = msg; save(); },
    async invite(i) { await wait(300); return { link: `${location.origin}/?invite=demo-${encodeURIComponent(i.email)}`, emailed: true }; },
    async setExamResult(k, r) { st.examResults[k] = r; save(); },

    async billing() {
      const b = st.billing;
      const later = (days: number) => new Date(Date.parse(b!.at) + days * 86_400_000).toISOString();
      return {
        ready: true, unitAmount: UNIT_AMOUNT, employees: current().length,
        subscription: b ? { status: "active", startedAt: b.at, method: b.method, quantity: current().length, nextAt: later(30), endsAt: null } : null,
        invoices: b ? [{ id: "sample", number: "SAMPLE-0001", at: b.at, amount: UNIT_AMOUNT * employees.length, status: b.method === "card" ? "paid" : "open", dueAt: b.method === "bank" ? later(30) : null, url: null }] : [],
      };
    },
    async startBilling(method) { await wait(300); st.billing = { method, at: new Date().toISOString() }; save(); return null; },
    async billingPortal() { return null; },

    // Fictional companies, one for each state
    async overview() {
      const sec = (days: number) => Math.floor(LOADED_AT / 1000) + days * 86_400;
      const sub = (quantity: number, o: Partial<StripeSubscription> = {}): StripeSubscription => ({ id: "s", status: "active", start_date: sec(-100), collection_method: "charge_automatically", cancel_at: null, cancel_at_period_end: false, items: { data: [{ id: "i", quantity, current_period_end: sec(20), price: { id: "p" } }] }, ...o });
      const inv = (total: number, due: number) => [{ id: "v", number: null, created: sec(due - 30), total, status: "open", due_date: sec(due), hosted_invoice_url: null }];
      const co = (id: string, name: string, employees: number) => ({ id, name, employees, since: ago(120), stripeUrl: null });
      return { ready: true, unitAmount: UNIT_AMOUNT, rows: [
        toCompanyRow(co("1", "見本不動産A", 12), UNIT_AMOUNT, [sub(12)], []),
        toCompanyRow(co("2", "見本不動産B", 8), UNIT_AMOUNT, [sub(8, { collection_method: "send_invoice" })], inv(4000, 12)),
        toCompanyRow(co("3", "見本不動産C", 20), UNIT_AMOUNT, [sub(20, { status: "past_due", collection_method: "send_invoice" })], inv(10000, -6)),
        toCompanyRow(co("4", "見本不動産D", 6), UNIT_AMOUNT, [], []),
        toCompanyRow(co("5", "見本不動産E", 3), UNIT_AMOUNT, [sub(3, { cancel_at_period_end: true })], []),
      ] };
    },

    async me(): Promise<MyView> {
      const k = st.user!;
      return {
        messages: st.followUps[k] ? [{ body: st.followUps[k], createdAt: new Date().toISOString() }] : [],
        consented: !!st.consents[k],
        attempts: attemptsOf(k),
        textReads: st.textReads[k] ?? [],
        textChapters: textChaptersOf(k),
        award: st.awards[k] ?? null,
      };
    },
    async consent() { st.consents[st.user!] = true; save(); },
    async recordAttempt(a) {
      const k = st.user!;
      (st.extra[k] ||= []).push({ question_id: a.question_id, category: a.category, correct: a.correct, ms: a.ms, mode: a.mode, answered_at: new Date().toISOString() });
      save();
    },
    async recordTextRead(r) {
      const list = (st.textReads[st.user!] ||= []);
      if (!list.some((x) => x.chapter === r.chapter)) list.push({ ...r, readAt: new Date().toISOString() });
      save();
    },
  };
}

function ago(days: number) { return new Date(LOADED_AT - days * 86_400_000).toISOString(); }

export function resetDemo() { try { localStorage.removeItem(KEY); } catch { /* ignore */ } }
