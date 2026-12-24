// Award rules set by the company, and the server-side guard that keeps an amount within them.
// An admin may edit a proposal; this decides the ceiling, so an edited number is never trusted as-is.

import type { PayMethod } from "./payout.ts";

export type AwardRules = {
  currency: string; // "JPY"
  examFee: number; // exam fee reimbursed to employees who studied seriously
  examFeeOnlyIfPassed: boolean; // false: pass or fail / true: only employees who also passed
  passBonus: number; // bonus paid on passing
  minMinutes: number; // minimum study time over the evaluation period
  // Optional, per company: chapters of the textbook (takken-drill.com/text/, 45 chapters) an employee
  // must have read for the exam fee. 0 = off (the default): reading is free and not judged.
  minTextChapters?: number;
  payMethod?: PayMethod; // how approved awards are paid (payout.ts); missing = with the salary
};

export const TEXT_CHAPTERS = 45;

// True when the company requires textbook reading and this employee has not read enough chapters yet
export const textShort = (rules: AwardRules, textChapters: number) => (rules.minTextChapters ?? 0) > 0 && textChapters < rules.minTextChapters!;

export const DEFAULT_RULES: AwardRules = {
  currency: "JPY",
  examFee: 8200,
  examFeeOnlyIfPassed: false,
  passBonus: 30000,
  minMinutes: 600,
  minTextChapters: 0,
  payMethod: "payroll",
};

export type AwardProposal = { examFee: number; passBonus: number };

// passed: null until results are out. The pass bonus (and the exam fee, when the company pays it
// only to those who passed) waits for the result.
// textChapters: textbook chapters read; below the company's minimum the exam fee is 0.
export function clampAward(p: AwardProposal, rules: AwardRules, passed: boolean | null, textChapters: number): AwardProposal {
  const fit = (v: number, max: number) => Math.max(0, Math.min(Math.round(Number(v) || 0), max));
  return {
    examFee: (rules.examFeeOnlyIfPassed && !passed) || textShort(rules, textChapters) ? 0 : fit(p.examFee, rules.examFee),
    passBonus: passed ? fit(p.passBonus, rules.passBonus) : 0,
  };
}

// What the rules pay on study time, the exam result and textbook chapters. The answer-pattern checks
// in signals.ts decide whether this goes to the admin as a plain proposal or needs a closer look.
export function ruleAward(minutes: number, rules: AwardRules, passed: boolean | null, textChapters: number): AwardProposal {
  const studied = minutes >= rules.minMinutes && (!rules.examFeeOnlyIfPassed || !!passed) && !textShort(rules, textChapters);
  return { examFee: studied ? rules.examFee : 0, passBonus: passed ? rules.passBonus : 0 };
}
