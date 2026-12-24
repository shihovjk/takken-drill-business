import { describe, expect, it } from "vitest";
import { clampAward, DEFAULT_RULES, ruleAward } from "./award.ts";
import { liveSubscription, type StripeSubscription, toCompanyRow, toInvoices, toSubscription } from "./billing.ts";
import { cleanEmployeeNo, payCsv, payMethodOf } from "./payout.ts";
import { daysLeft, examDateFor, paceDiagnosis } from "./exam.ts";
import { type Attempt, computeMetrics } from "./metrics.ts";

const NOW = Date.parse("2026-10-04T12:00:00+09:00");
const at = (daysAgo: number) => new Date(NOW - daysAgo * 86_400_000).toISOString();

describe("exam", () => {
  it("exam day is the third Sunday of October", () => {
    expect(examDateFor(2026)).toBe("2026-10-18");
    expect(examDateFor(2025)).toBe("2025-10-19");
    expect(daysLeft("2026-10-18", NOW)).toBe(14);
  });
  it("predicts the score from category accuracy x exam points", () => {
    const d = paceDiagnosis({ gyoho: { right: 18, wrong: 2 }, kenri: { right: 7, wrong: 7 }, seigen: { right: 6, wrong: 2 }, zei: { right: 6, wrong: 2 } }, 14);
    expect(d.score).toBe(18 + 7 + 6 + 6);
  });
});

describe("metrics", () => {
  // Memorizer: 88% right but 9 seconds per question
  const memorizer: Attempt[] = Array.from({ length: 100 }, (_, i) => ({
    question_id: `q${i % 50}`, category: "gyoho", correct: i % 25 >= 3, ms: 9000, answered_at: at(i % 20),
  }));
  it("reports accuracy, median speed and the share of too-fast answers", () => {
    const m = computeMetrics(memorizer, NOW);
    expect(m.accuracy).toBe(88);
    expect(m.medianSec).toBe(9);
    expect(m.fastShare).toBe(100);
    expect(m.byCategory.gyoho.n).toBe(100);
    expect(m.byCategory.kenri.n).toBe(0);
    expect(m.weeks).toHaveLength(8);
    expect(m.weeks.reduce((s, w) => s + w.n, 0)).toBe(100);
    expect(m.studyDays).toBe(20);
  });
  it("keeps true/false answers out of 4-choice speed and accuracy", () => {
    const mixed: Attempt[] = [
      { question_id: "a", category: "gyoho", correct: true, ms: 90_000, answered_at: at(1) },
      { question_id: "b", category: "gyoho", correct: false, ms: 5_000, answered_at: at(1), mode: "ox" },
      { question_id: "c", category: "gyoho", correct: true, ms: null, answered_at: at(1), mode: "mock" },
    ];
    const m = computeMetrics(mixed, NOW);
    expect(m.medianSec).toBe(90);
    expect(m.fastShare).toBe(0);
    expect(m.accuracy).toBe(100);
    expect(m.n).toBe(3);
    expect(m.minutes).toBe(Math.round((90 + 5 + 120) / 60));
  });
  it("caps idle time when counting study minutes", () => {
    const idle: Attempt[] = [{ question_id: "a", category: "zei", correct: true, ms: 3_600_000, answered_at: at(1) }];
    expect(computeMetrics(idle, NOW).minutes).toBe(10);
  });
});

describe("award", () => {
  it("never pays more than the rules allow, and no bonus before passing", () => {
    expect(clampAward({ examFee: 99999, passBonus: 99999 }, DEFAULT_RULES, null, 0)).toEqual({ examFee: 8200, passBonus: 0 });
    expect(clampAward({ examFee: -5, passBonus: 50000 }, DEFAULT_RULES, true, 0)).toEqual({ examFee: 0, passBonus: 30000 });
    const onlyPassed = { ...DEFAULT_RULES, examFeeOnlyIfPassed: true };
    expect(clampAward({ examFee: 8200, passBonus: 30000 }, onlyPassed, null, 0)).toEqual({ examFee: 0, passBonus: 0 });
    expect(clampAward({ examFee: 8200, passBonus: 30000 }, onlyPassed, true, 0)).toEqual({ examFee: 8200, passBonus: 30000 });
  });
  it("can require textbook chapters for the exam fee (off by default)", () => {
    const text = { ...DEFAULT_RULES, minTextChapters: 10 };
    expect(clampAward({ examFee: 8200, passBonus: 30000 }, text, true, 9)).toEqual({ examFee: 0, passBonus: 30000 });
    expect(clampAward({ examFee: 8200, passBonus: 0 }, text, null, 10)).toEqual({ examFee: 8200, passBonus: 0 });
    expect(ruleAward(900, text, null, 3).examFee).toBe(0);
    expect(ruleAward(900, DEFAULT_RULES, null, 0).examFee).toBe(8200);
  });
});

import { propose } from "./signals.ts";

describe("billing", () => {
  const sub = (o: Partial<StripeSubscription>): StripeSubscription => ({ id: "s", status: "active", start_date: 1_700_000_000, collection_method: "charge_automatically", cancel_at: null, cancel_at_period_end: false, items: { data: [{ id: "i", quantity: 3, current_period_end: 1_800_000_000, price: { id: "p" } }] }, ...o });
  it("finds the contract in force, not an ended or never-paid one", () => {
    expect(liveSubscription([sub({ id: "a", status: "canceled" }), sub({ id: "b", status: "incomplete" })])).toBeNull();
    expect(liveSubscription([sub({ id: "a", status: "canceled" }), sub({ id: "b", status: "past_due" })])?.id).toBe("b");
  });
  it("summarizes a contract", () => {
    expect(toSubscription(sub({}))).toMatchObject({ status: "active", method: "card", quantity: 3, endsAt: null });
    expect(toSubscription(sub({ status: "unpaid", collection_method: "send_invoice" }))).toMatchObject({ status: "past_due", method: "bank" });
    const ending = toSubscription(sub({ cancel_at_period_end: true }))!;
    expect(ending.endsAt).toBe(ending.nextAt);
  });
  it("shows the operator where each company stands", () => {
    const c = { id: "c", name: "A", since: "", employees: 4, stripeUrl: null };
    const open = (due: number) => [{ id: "v", number: null, created: 1, total: 1500, status: "open", due_date: due, hosted_invoice_url: null }];
    const now = 2_000_000;
    expect(toCompanyRow(c, 500, [], [], now)).toMatchObject({ state: "none", monthly: 2000, unpaid: 0 });
    expect(toCompanyRow(c, 500, [sub({ status: "canceled" })], [], now).state).toBe("ended");
    expect(toCompanyRow(c, 500, [sub({})], open(3000), now)).toMatchObject({ state: "active", monthly: 1500, unpaid: 1500 });
    expect(toCompanyRow(c, 500, [sub({})], open(1000), now).state).toBe("overdue");
    expect(toCompanyRow(c, 500, [sub({ cancel_at_period_end: true })], [], now).state).toBe("ending");
  });
  it("marks unpaid invoices past their due date and hides drafts", () => {
    const inv = (status: string, due: number | null) => ({ id: status, number: null, created: 1000, total: 500, status, due_date: due, hosted_invoice_url: null });
    expect(toInvoices([inv("draft", null), inv("open", 3000), inv("open", 1000), inv("paid", 1000)], 2_000_000).map((i) => i.status)).toEqual(["open", "overdue", "paid"]);
  });
});

describe("payout", () => {
  it("falls back to payroll when the method is missing or unknown", () => {
    expect(payMethodOf(undefined)).toBe("payroll");
    expect(payMethodOf("bitcoin")).toBe("payroll");
    expect(payMethodOf("bank")).toBe("bank");
  });
  it("cleans employee numbers but keeps leading zeros", () => {
    expect(cleanEmployeeNo(" ００１２ ")).toBe("0012");
    expect(cleanEmployeeNo(null)).toBe("");
  });
  it("writes one CSV line per employee, starting with the employee number", () => {
    const f = payCsv("bank", "2026-12-22", [{ employeeNo: "0012", name: '佐藤 "健"', dept: "営業,1課", examFee: 8200, passBonus: 30000 }]);
    expect(f.name).toBe("takken-awards-bank-2026-12-22.csv");
    expect(f.content).toBe('\uFEFF"社員番号","氏名","部署","受験費用","合格奨励金","合計"\r\n"0012","佐藤 ""健""","営業,1課","8200","30000","38200"');
  });
});

describe("propose", () => {
  const steady: Attempt[] = Array.from({ length: 400 }, (_, i) => ({
    question_id: `q${i}`, category: (["gyoho", "kenri", "seigen", "zei"] as const)[i % 4], correct: i % 3 > 0, ms: 90_000, answered_at: at(i % 50),
  }));
  const memorizer: Attempt[] = Array.from({ length: 3000 }, (_, i) => ({
    question_id: `q${i % 50}`, category: "gyoho", correct: i % 25 >= 3, ms: 15_000, answered_at: at(i % 50),
  }));
  it("proposes the rule amount for steady study", () => {
    const p = propose(computeMetrics(steady, NOW), DEFAULT_RULES, null, 0);
    expect(p).toMatchObject({ status: "proposed", examFee: 8200, passBonus: 0 });
    expect(propose(computeMetrics(steady, NOW), DEFAULT_RULES, true, 0).passBonus).toBe(30000);
  });
  it("sends fast high-accuracy answering to follow-up", () => {
    const p = propose(computeMetrics(memorizer, NOW), DEFAULT_RULES, null, 0);
    expect(p.status).toBe("follow_up");
    expect(p.flags).toContain("too_fast_for_accuracy");
  });
  it("proposes self-pay below the minimum time, but still the bonus after passing", () => {
    const little = steady.slice(0, 20);
    expect(propose(computeMetrics(little, NOW), DEFAULT_RULES, null, 0)).toMatchObject({ status: "self_pay", examFee: 0, flags: ["low_volume"] });
    expect(propose(computeMetrics(little, NOW), DEFAULT_RULES, true, 0)).toMatchObject({ status: "proposed", examFee: 0, passBonus: 30000 });
  });
  it("waits for the result when the exam fee is only paid to those who pass", () => {
    const onlyPassed = { ...DEFAULT_RULES, examFeeOnlyIfPassed: true };
    expect(propose(computeMetrics(steady, NOW), onlyPassed, null, 0)).toMatchObject({ status: "proposed", examFee: 0 });
    expect(propose(computeMetrics(steady, NOW), onlyPassed, false, 0).status).toBe("self_pay");
  });
});
