// Offline demo: runs entirely in the browser from src/data/demo.json, with changes kept in localStorage.
// It shows the screens without Supabase. Proposals come from the same rules (signals.ts propose) as the
// live backend, and the payroll CSV is made here in the browser.
import { clampAward, DEFAULT_RULES, TEXT_CHAPTERS, type AwardRules } from "@core/award.ts";
import type { CategoryId } from "@core/exam.ts";
import { type Attempt, computeMetrics } from "@core/metrics.ts";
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
};

const KEY = "tdb-demo-v2";
const LOADED_AT = Date.now();
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const qs = questions as { id: string; category: CategoryId }[];

export async function createDemoBackend(): Promise<Backend> {
  const data = (await import("../data/demo.json")).default as unknown as DemoData;
  const employees = data.members.filter((m) => m.role === "employee");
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
    currency: st.rules.currency, flags: proposalOf(k).flags, editedNote: note, confirmedAt: new Date().toISOString(), exportId: null,
  });

  function csvOf(exportId: string) {
    const exp = st.exports.find((e) => e.id === exportId)!;
    const esc = (v: string | number) => `"${String(v).replaceAll('"', '""')}"`;
    const lines = [["氏名", "部署", "受験費用", "合格奨励金", "合計", "通貨", "社員ID"].map(esc).join(",")];
    for (const [k, a] of Object.entries(st.awards)) {
      if (a.exportId !== exportId) continue;
      const m = memberOf(k);
      lines.push([m.name, m.dept, a.examFee, a.passBonus, a.examFee + a.passBonus, a.currency, k].map(esc).join(","));
    }
    return { name: `takken-awards-${exp.at.slice(0, 10)}.csv`, mime: "text/csv", content: "﻿" + lines.join("\r\n") };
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
        st.awards[m.key] = { ...decide(m.key, p.examFee, p.passBonus, null), status: "exported", confirmedAt: ago(9), exportId: id };
      });
      st.exports.push({ id, at: ago(9), total: early.reduce((t, m) => t + st.awards[m.key].examFee + st.awards[m.key].passBonus, 0), count: early.length });
    }
    return st;
  };

  try { st = JSON.parse(localStorage.getItem(KEY) || "null"); } catch { /* fall through */ }
  st = st! && st.v === 2 ? st : fresh();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch { /* private mode: keep in memory */ } };

  const row = (k: string): EmployeeRow => {
    const m = memberOf(k);
    return {
      userId: k, name: m.name, nameEn: m.nameEn, dept: m.dept, deptEn: m.deptEn, examResult: st.examResults[k],
      metrics: computeMetrics(attemptsOf(k)), textChapters: textChaptersOf(k), proposal: proposalOf(k), award: st.awards[k] || null,
    };
  };

  const session = (): Session | null => {
    if (!st.user) return null;
    const m = memberOf(st.user);
    return { userId: m.key, role: m.role, name: m.name, nameEn: m.nameEn, companyName: data.company.name, companyNameEn: data.company.nameEn };
  };

  return {
    mode: "demo",
    async session() { return session(); },
    demoLogins: () => [
      { key: "admin", label: "会社の管理者", labelEn: "Company admin" },
      { key: "e02", label: "社員A", labelEn: "Employee A" },
      { key: "e01", label: "社員B", labelEn: "Employee B" },
    ],
    async signIn(key) { st.user = key; save(); return session()!; },
    async signOut() { st.user = null; save(); },

    async employees() { return employees.map((m) => row(m.key)); },
    async exports() { return st.exports; },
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
      ready.forEach((k) => Object.assign(st.awards[k], { status: "exported", exportId: id }));
      st.exports.unshift({ id, at: new Date().toISOString(), total: ready.reduce((t, k) => t + st.awards[k].examFee + st.awards[k].passBonus, 0), count: ready.length });
      save();
      download(csvOf(id));
    },
    async downloadCsv(id) { download(csvOf(id)); },
    async sendFollowUp(k, msg) { st.followUps[k] = msg; save(); },
    async invite(i) { await wait(300); return { link: `${location.origin}/?invite=demo-${encodeURIComponent(i.email)}`, emailed: true }; },
    async setExamResult(k, r) { st.examResults[k] = r; save(); },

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
