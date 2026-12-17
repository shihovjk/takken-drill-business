// What each check in signals.ts means for this employee, in words, with the figures behind it
import type { AwardRules } from "@core/award.ts";
import type { Metrics } from "@core/metrics.ts";
import type { FlagCode } from "@core/signals.ts";

export function flagText(code: FlagCode, m: Metrics, rules: AwardRules): [ja: string, en: string] {
  const last = m.weeks[m.weeks.length - 1];
  const before = m.weeks.slice(0, -1).reduce((s, w) => s + w.minutes, 0);
  const h = (min: number) => Math.round((min / 60) * 10) / 10;
  switch (code) {
    case "low_volume":
      return [`直近8週の学習時間は${h(m.minutes)}時間で、会社の条件（${h(rules.minMinutes)}時間）に届いていません。`,
        `${h(m.minutes)} h of study in the last 8 weeks, below the company's ${h(rules.minMinutes)} h.`];
    case "too_fast_for_accuracy":
      return [`正答率${m.accuracy}%に対して、1問の時間が${m.medianSec}秒（10秒未満の解答が${m.fastShare}%）。4択は読むだけで1分ほどかかるため、答えを覚えて選んでいる可能性があります。`,
        `${m.accuracy}% accuracy at ${m.medianSec} s per question (${m.fastShare}% under 10 s). Reading a 4-choice question takes about a minute, so answers may be memorized.`];
    case "guessing":
      return [`1問${m.medianSec}秒で正答率${m.accuracy}%（4択の当て推量は25%）。問題を読まずに選んでいる可能性があります。`,
        `${m.medianSec} s per question at ${m.accuracy}% accuracy (guessing gives 25%). Questions may not be read.`];
    case "last_minute_spike":
      return [`直近1週間で${last?.minutes ?? 0}分。それまでの7週間（合計${before}分）より多く、直前の追い込みです。`,
        `${last?.minutes ?? 0} min in the last week, more than the ${before} min of the 7 weeks before: a last-minute push.`];
    case "inconsistent":
      return ["週ごとの正答率の差が30ポイント以上あり、学習が安定していません（支給の判断には使いません）。",
        "Weekly accuracy varies by 30 points or more (a coaching note, not used for the award)."];
    case "category_gap":
      return ["分野ごとの正答率に25ポイント以上の差があります（支給の判断には使いません）。",
        "Accuracy differs by 25 points or more between subjects (a coaching note, not used for the award)."];
  }
}
