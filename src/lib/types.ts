import type { AwardRules } from "@core/award.ts";
import type { Billing, BillingMethod, Overview } from "@core/billing.ts";
import type { PayMethod } from "@core/payout.ts";
import type { Attempt, Metrics } from "@core/metrics.ts";
import type { FlagCode, Proposal } from "@core/signals.ts";

export type Role = "admin" | "employee";
export type ExamResult = "pending" | "passed" | "failed";

// A decision the admin made. Until then the row shows the rules' proposal (Proposal).
export type Award = {
  id: string;
  status: "approved" | "self_pay" | "exported"; // exported = in a payment CSV
  examFee: number;
  passBonus: number;
  currency: string;
  flags: FlagCode[];
  editedNote: string | null;
  confirmedAt: string;
  exportId: string | null;
  payMethod: PayMethod | null; // set when exported
};

// What the grid shows for an employee: the decision once made, otherwise the proposal
export type RowStatus = Proposal["status"] | Award["status"];

export type EmployeeRow = {
  userId: string;
  name: string;
  nameEn: string;
  dept: string;
  deptEn: string;
  employeeNo: string; // the company's own number, "" when not set
  examResult: ExamResult;
  metrics: Metrics;
  textChapters: number; // textbook chapters read (takken-drill.com/text/, opened from the employee app)
  proposal: Proposal; // what the rules propose (signals.ts propose)
  award: Award | null;
};

export const statusOf = (r: Pick<EmployeeRow, "proposal" | "award">): RowStatus => r.award?.status ?? r.proposal.status;

export type Session = { userId: string; role: Role; name: string; nameEn: string; companyName: string; companyNameEn: string };

// One payment CSV: the approved awards exported together
export type ExportRecord = { id: string; at: string; method: PayMethod; total: number; count: number };

export type Message = { body: string; createdAt: string };

// One textbook chapter the employee read to the end (sent by the chapter page; see public/study/bridge.js)
export type TextRead = { chapter: string; title: string; seconds: number; readAt: string };

export type MyView = {
  messages: Message[]; // follow-ups from the company
  consented: boolean;
  attempts: Attempt[];
  textReads: TextRead[];
  textChapters: number; // chapters read (same count the admin sees)
  award: Award | null; // only once decided by the admin
};

export interface Backend {
  readonly mode: "demo" | "live";
  session(): Promise<Session | null>;
  sampleEmail(role: Role): string | null; // an address to try when there is no real sign-in (offline)
  // Sign-in: Google (leaves the page and comes back), or a one-time code by email. Nobody has a password.
  signInWithGoogle(target: Role | "invited" | "operator"): Promise<void>;
  sendCode(email: string): Promise<void>;
  verifyCode(email: string, code: string): Promise<void>;
  enter(role: Role | null): Promise<Session>; // after signing in: joins through an invitation, and checks the role that was chosen
  arrival(): { problem: string | null; role: Role | null; invited: boolean }; // how this page was opened: back from Google, or an invitation
  signOut(): Promise<void>;

  // Admin
  employees(): Promise<EmployeeRow[]>;
  exports(): Promise<ExportRecord[]>;
  rules(): Promise<AwardRules>;
  saveRules(r: AwardRules): Promise<void>;
  confirm(userIds: string[], edit?: { examFee: number; passBonus: number; note: string }): Promise<void>;
  setSelfPay(userIds: string[]): Promise<void>;
  exportCsv(userIds: string[]): Promise<void>; // downloads the payment CSV, for the company's payment method
  downloadCsv(exportId: string): Promise<void>;
  removeEmployee(userId: string): Promise<void>; // left the company: study data is deleted, paid awards stay
  setEmployeeNo(userId: string, no: string): Promise<void>;
  sendFollowUp(userId: string, message: string): Promise<void>;
  setExamResult(userId: string, r: ExamResult): Promise<void>;
  invite(i: { email: string; name: string; department: string; employeeNo: string }): Promise<{ link: string; emailed: boolean }>;

  // The company's own monthly fee (Stripe)
  billing(): Promise<Billing>;
  startBilling(method: BillingMethod): Promise<string | null>; // Stripe's payment page to go to, or null when nothing more is needed
  billingPortal(): Promise<string | null>;

  // The operator of this service (/?operator)
  overview(): Promise<Overview>;

  // Employee
  me(): Promise<MyView>;
  consent(): Promise<void>;
  recordAttempt(a: { question_id: string; category: Attempt["category"]; correct: boolean; ms: number | null; mode: "four" | "ox" | "mock"; choice?: number }): Promise<void>;
  recordTextRead(r: { chapter: string; title: string; seconds: number }): Promise<void>;
}
