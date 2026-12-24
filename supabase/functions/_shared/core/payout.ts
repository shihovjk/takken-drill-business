// How a company pays the approved awards, and the CSV it uses to do so.
// The app never moves money or stores bank accounts: it hands over a list keyed by the company's own
// employee numbers, which its payroll software or bank already ties to each person's account.

//   payroll : added to the salary as an allowance (the default, and the usual way in Japan)
//   bank    : a bank transfer separate from the salary
//   cash    : handed over in cash
//   paypal  : sent by the company from its own PayPal account
export const PAY_METHODS = ["payroll", "bank", "cash", "paypal"] as const;
export type PayMethod = (typeof PAY_METHODS)[number];

// Unknown or missing (companies and exports from before this setting) means payroll
export const payMethodOf = (v: unknown): PayMethod => PAY_METHODS.find((m) => m === v) ?? "payroll";

// Trimmed, half-width: full-width digits typed with a Japanese keyboard must still match the payroll software
export const cleanEmployeeNo = (v: unknown) => String(v ?? "").normalize("NFKC").trim().slice(0, 30);

export type PayLine = { employeeNo: string; name: string; dept: string; examFee: number; passBonus: number };
export type CsvFile = { name: string; mime: string; content: string };

export function payCsv(method: PayMethod, day: string, lines: PayLine[]): CsvFile {
  const esc = (v: string | number) => `"${String(v).replaceAll('"', '""')}"`;
  const rows = [
    ["社員番号", "氏名", "部署", "受験費用", "合格奨励金", "合計"],
    ...lines.map((l) => [l.employeeNo, l.name, l.dept, l.examFee, l.passBonus, l.examFee + l.passBonus]),
  ];
  // BOM so Excel opens the Japanese names correctly
  return { name: `takken-awards-${method}-${day}.csv`, mime: "text/csv", content: "\uFEFF" + rows.map((r) => r.map(esc).join(",")).join("\r\n") };
}
