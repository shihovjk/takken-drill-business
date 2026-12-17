// Plain checks on the accuracy/speed figures, and the proposal they lead to. The same code runs in
// the browser (to show the proposal) and on the server (to confirm it), so both always agree.
import { ruleAward, type AwardProposal, type AwardRules } from "./award.ts";
import type { Metrics } from "./metrics.ts";

export type Signals = {
  meets_min_minutes: boolean;
  too_fast_for_accuracy: boolean; // high accuracy at a pace too fast to read the question (fastShare = answers under FAST_SEC)
  guessing: boolean; // near-random accuracy at a fast pace
  last_minute_spike: boolean; // latest week outweighs the 7 weeks before
  inconsistent: boolean; // weekly accuracy swings a lot
  category_gap: boolean; // one category far behind the others
};
export type FlagCode = Exclude<keyof Signals, "meets_min_minutes"> | "low_volume";

export function signals(m: Metrics, rules: AwardRules): Signals {
  const acc = m.accuracy ?? 0, med = m.medianSec ?? Infinity, fast = m.fastShare ?? 0;
  const last = m.weeks[m.weeks.length - 1];
  const before = m.weeks.slice(0, -1).reduce((s, w) => s + w.minutes, 0);
  const weekly = m.weeks.filter((w) => w.n >= 20 && w.accuracy != null).map((w) => w.accuracy!);
  const cats = Object.values(m.byCategory).filter((c) => c.n >= 20 && c.accuracy != null).map((c) => c.accuracy!);
  return {
    meets_min_minutes: m.minutes >= rules.minMinutes,
    too_fast_for_accuracy: acc >= 70 && (med < 20 || fast > 30),
    guessing: acc < 45 && med < 20,
    last_minute_spike: !!last && last.minutes > 60 && last.minutes > before,
    inconsistent: weekly.length >= 3 && Math.max(...weekly) - Math.min(...weekly) >= 30,
    category_gap: cats.length >= 2 && Math.max(...cats) - Math.min(...cats) >= 25,
  };
}

// Patterns that need a person to look before paying; uneven weeks or one weak category are coaching notes
const PATTERN = ["too_fast_for_accuracy", "guessing", "last_minute_spike"] as const;
const NOTES = ["inconsistent", "category_gap"] as const;

export type Proposal = AwardProposal & { status: "proposed" | "follow_up" | "self_pay"; flags: FlagCode[] };

// What to propose for one employee:
//   below the minimum study time       -> self_pay (a pass bonus is still proposed once they pass)
//   minimum met but a suspicious pattern -> follow_up (the admin checks before approving)
//   otherwise                          -> proposed, at the amounts the rules pay
// passed: null until results are out. textChapters: textbook chapters read.
export function propose(m: Metrics, rules: AwardRules, passed: boolean | null, textChapters: number): Proposal {
  const s = signals(m, rules);
  const flags: FlagCode[] = [
    ...(s.meets_min_minutes ? [] : ["low_volume" as const]),
    ...[...PATTERN, ...NOTES].filter((c) => s[c]),
  ];
  const amount = ruleAward(m.minutes, rules, passed, textChapters);
  // Paid only to those who pass, and the result is not out yet: wait as a proposal, not self-pay
  const waiting = rules.examFeeOnlyIfPassed && passed === null && amount.examFee === 0 && ruleAward(m.minutes, rules, true, textChapters).examFee > 0;
  const status = s.meets_min_minutes && PATTERN.some((c) => s[c]) ? "follow_up"
    : amount.examFee + amount.passBonus > 0 || waiting ? "proposed" : "self_pay";
  return { ...amount, status, flags };
}
