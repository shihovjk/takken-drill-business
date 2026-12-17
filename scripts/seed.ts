// Builds the demo company: 25 fictional employees with 8 weeks of study logs.
//
//   node scripts/seed.ts -> writes src/data/demo.json (used by the offline demo mode)
//
// All names are fictional. Dates are stored as "minutes before now" so the demo always looks current.
import { readFileSync, writeFileSync } from "node:fs";
import { DEFAULT_RULES } from "../supabase/functions/_shared/core/award.ts";
import { EXAM_POINTS, SEC_PER_Q, type CategoryId } from "../supabase/functions/_shared/core/exam.ts";
import { type Attempt, computeMetrics } from "../supabase/functions/_shared/core/metrics.ts";
import { propose } from "../supabase/functions/_shared/core/signals.ts";

type Persona = "diligent" | "memorizer" | "guesser" | "low" | "spike";
type Member = {
  key: string; name: string; nameEn: string; dept: string; deptEn: string;
  role: "admin" | "employee"; persona?: Persona; level?: number; examResult?: "pending" | "passed" | "failed";
  paidLastCycle?: boolean;
};

const MEMBERS: Member[] = [
  { key: "admin", name: "山本 恵", nameEn: "Megumi Yamamoto", dept: "総務部", deptEn: "General Affairs", role: "admin" },
  { key: "e01", name: "佐藤 健太", nameEn: "Kenta Sato", dept: "売買仲介1課", deptEn: "Sales 1", role: "employee", persona: "memorizer" },
  { key: "e02", name: "鈴木 美咲", nameEn: "Misaki Suzuki", dept: "賃貸管理課", deptEn: "Property Mgmt", role: "employee", persona: "diligent", level: 0.9, examResult: "passed" },
  { key: "e03", name: "高橋 翔", nameEn: "Sho Takahashi", dept: "売買仲介2課", deptEn: "Sales 2", role: "employee", persona: "guesser" },
  { key: "e04", name: "田中 優子", nameEn: "Yuko Tanaka", dept: "賃貸仲介課", deptEn: "Leasing", role: "employee", persona: "diligent", level: 0.7 },
  { key: "e05", name: "伊藤 大輔", nameEn: "Daisuke Ito", dept: "売買仲介1課", deptEn: "Sales 1", role: "employee", persona: "spike" },
  { key: "e06", name: "渡辺 彩", nameEn: "Aya Watanabe", dept: "賃貸仲介課", deptEn: "Leasing", role: "employee", persona: "low" },
  { key: "e07", name: "中村 拓也", nameEn: "Takuya Nakamura", dept: "売買仲介2課", deptEn: "Sales 2", role: "employee", persona: "diligent", level: 0.8, examResult: "passed" },
  { key: "e08", name: "小林 真由", nameEn: "Mayu Kobayashi", dept: "賃貸管理課", deptEn: "Property Mgmt", role: "employee", persona: "diligent", level: 0.55 },
  { key: "e09", name: "加藤 誠", nameEn: "Makoto Kato", dept: "売買仲介1課", deptEn: "Sales 1", role: "employee", persona: "diligent", level: 0.65, paidLastCycle: true },
  { key: "e10", name: "吉田 愛", nameEn: "Ai Yoshida", dept: "賃貸仲介課", deptEn: "Leasing", role: "employee", persona: "low" },
  { key: "e11", name: "山田 浩二", nameEn: "Koji Yamada", dept: "売買仲介2課", deptEn: "Sales 2", role: "employee", persona: "diligent", level: 0.75, paidLastCycle: true },
  { key: "e12", name: "佐々木 陽菜", nameEn: "Hina Sasaki", dept: "賃貸管理課", deptEn: "Property Mgmt", role: "employee", persona: "diligent", level: 0.6 },
  { key: "e13", name: "山口 隆", nameEn: "Takashi Yamaguchi", dept: "売買仲介1課", deptEn: "Sales 1", role: "employee", persona: "guesser" },
  { key: "e14", name: "松本 さくら", nameEn: "Sakura Matsumoto", dept: "賃貸仲介課", deptEn: "Leasing", role: "employee", persona: "diligent", level: 0.85, examResult: "passed" },
  { key: "e15", name: "井上 亮", nameEn: "Ryo Inoue", dept: "売買仲介2課", deptEn: "Sales 2", role: "employee", persona: "spike" },
  { key: "e16", name: "木村 奈々", nameEn: "Nana Kimura", dept: "賃貸管理課", deptEn: "Property Mgmt", role: "employee", persona: "diligent", level: 0.5 },
  { key: "e17", name: "林 健一", nameEn: "Kenichi Hayashi", dept: "売買仲介1課", deptEn: "Sales 1", role: "employee", persona: "low" },
  { key: "e18", name: "斎藤 美穂", nameEn: "Miho Saito", dept: "賃貸仲介課", deptEn: "Leasing", role: "employee", persona: "diligent", level: 0.7, paidLastCycle: true },
  { key: "e19", name: "清水 大樹", nameEn: "Daiki Shimizu", dept: "売買仲介2課", deptEn: "Sales 2", role: "employee", persona: "memorizer" },
  { key: "e20", name: "山崎 結衣", nameEn: "Yui Yamazaki", dept: "賃貸管理課", deptEn: "Property Mgmt", role: "employee", persona: "diligent", level: 0.65 },
  { key: "e21", name: "森 俊介", nameEn: "Shunsuke Mori", dept: "売買仲介1課", deptEn: "Sales 1", role: "employee", persona: "diligent", level: 0.45 },
  { key: "e22", name: "池田 千尋", nameEn: "Chihiro Ikeda", dept: "賃貸仲介課", deptEn: "Leasing", role: "employee", persona: "diligent", level: 0.8 },
  { key: "e23", name: "橋本 直人", nameEn: "Naoto Hashimoto", dept: "売買仲介2課", deptEn: "Sales 2", role: "employee", persona: "low" },
  { key: "e24", name: "石川 舞", nameEn: "Mai Ishikawa", dept: "賃貸管理課", deptEn: "Property Mgmt", role: "employee", persona: "diligent", level: 0.6, examResult: "failed" },
  { key: "e25", name: "前田 悠斗", nameEn: "Yuto Maeda", dept: "売買仲介1課", deptEn: "Sales 1", role: "employee", persona: "diligent", level: 0.7 },
];

// ---------- Deterministic random numbers (same demo every time) ----------
let seed = 20261018;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const between = (a: number, b: number) => a + (b - a) * rand();
const logNormal = (median: number, spread = 0.35) => median * Math.exp(spread * Math.sqrt(-2 * Math.log(rand() || 1e-9)) * Math.cos(2 * Math.PI * rand()));

const questions: { id: string; category: CategoryId; choices: unknown[] }[] = JSON.parse(readFileSync(new URL("../src/data/questions.json", import.meta.url), "utf8"));
const byCat = (c: CategoryId) => questions.filter((q) => q.category === c);
const CAT_WEIGHTS = Object.entries(EXAM_POINTS) as [CategoryId, number][];
const pickCat = (): CategoryId => {
  let r = rand() * 50;
  for (const [c, w] of CAT_WEIGHTS) if ((r -= w) < 0) return c;
  return "gyoho";
};

// Week w = 0 (8 weeks ago) .. 7 (this week): answers per week, accuracy, median seconds, how bunched up
function weekPlan(m: Member, w: number) {
  const L = m.level ?? 0.6;
  switch (m.persona) {
    // Many fast answers: the study-time rule alone would pass them, which is the point of the demo
    case "memorizer": return { n: Math.round(between(520, 580)), acc: between(0.87, 0.89), sec: between(8.6, 9.4), cram: false };
    case "guesser": return { n: Math.round(between(430, 500)), acc: between(0.3, 0.38), sec: between(9, 12), cram: false };
    case "low": return { n: Math.round(between(0, 12)), acc: between(0.45, 0.6), sec: between(70, 110), cram: false };
    case "spike": return w < 7
      ? { n: Math.round(between(0, 6)), acc: between(0.4, 0.5), sec: between(80, 110), cram: false }
      : { n: Math.round(between(200, 230)), acc: between(0.62, 0.7), sec: between(55, 75), cram: true };
    default: return { n: Math.round(between(35, 60) + L * 50), acc: Math.min(0.92, 0.48 + L * 0.25 + w * 0.02 * L + between(-0.03, 0.03)), sec: between(70, 115), cram: false };
  }
}

const WEEK_MIN = 7 * 24 * 60;
type Row = [number, number, number, number]; // question index, correct 0/1, ms, minutes ago
function makeAttempts(m: Member): Row[] {
  const rows: Row[] = [];
  for (let w = 0; w < 8; w++) {
    const p = weekPlan(m, w);
    for (let i = 0; i < p.n; i++) {
      const cat = pickCat();
      const pool = byCat(cat);
      const qIdx = questions.indexOf(pool[Math.floor(rand() * pool.length)]);
      const correct = rand() < p.acc ? 1 : 0;
      const ms = Math.round(Math.min(logNormal(p.sec), SEC_PER_Q * 6) * 1000);
      // Cramming: everything in the last ~36 hours; otherwise spread over the week in the evenings
      const weekStartAgo = (8 - w) * WEEK_MIN;
      const ago = p.cram ? Math.round(between(60, 36 * 60)) : Math.round(weekStartAgo - between(0, WEEK_MIN - 60));
      rows.push([qIdx, correct, ms, Math.max(5, ago)]);
    }
  }
  return rows.sort((a, b) => b[3] - a[3]);
}

const toAttempts = (rows: Row[], now: number): Attempt[] => rows.map(([q, ok, ms, ago]) => ({
  question_id: questions[q].id, category: questions[q].category, correct: !!ok, ms,
  answered_at: new Date(now - ago * 60_000).toISOString(),
}));

// ---------- Build ----------
const NOW = Date.now();
const out = {
  note: "Generated by scripts/seed.ts. All people are fictional. Times are minutes before page load.",
  company: { name: "みらい不動産株式会社", nameEn: "Mirai Realty Co., Ltd.", rules: DEFAULT_RULES },
  members: MEMBERS.map(({ persona, level, ...m }) => ({ ...m, examResult: m.examResult ?? "pending" })),
  attempts: {} as Record<string, Row[]>,
};
for (const m of MEMBERS) {
  if (m.role !== "employee") continue;
  const rows = makeAttempts(m);
  out.attempts[m.key] = rows;
}
writeFileSync(new URL("../src/data/demo.json", import.meta.url), JSON.stringify(out));
const total = Object.values(out.attempts).reduce((s, r) => s + r.length, 0);
console.log(`demo.json: ${out.members.length} members, ${total} answers`);
for (const k of ["e01", "e02", "e03", "e05"]) {
  const x = computeMetrics(toAttempts(out.attempts[k], NOW), NOW);
  console.log(k, { acc: x.accuracy, medianSec: x.medianSec, fast: x.fastShare, n: x.n, minutes: x.minutes, status: propose(x, DEFAULT_RULES, null, 0).status });
}

