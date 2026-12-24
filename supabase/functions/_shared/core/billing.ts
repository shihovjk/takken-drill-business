// The monthly fee a company pays for the app (not the awards it pays its employees; see payout.ts).
// Stripe holds everything: cards, bank transfers, invoices, the subscription. We store only the
// Stripe customer id and turn Stripe's objects into the small summary the admin page shows.

export const UNIT_AMOUNT = 500; // JPY per employee per month; the price charged is the one set in Stripe

export type BillingMethod = "card" | "bank";
export type Invoice = {
  id: string;
  number: string | null;
  at: string;
  amount: number;
  status: "open" | "overdue" | "paid" | "void";
  dueAt: string | null;
  url: string | null; // Stripe's page for this invoice: pay it, or see where to transfer to
};
export type Contract = { status: "active" | "past_due"; method: BillingMethod; quantity: number; startedAt: string | null; nextAt: string | null; endsAt: string | null };
export type Billing = {
  ready: boolean; // false until Stripe is set up on the server
  unitAmount: number;
  employees: number;
  subscription: Contract | null;
  invoices: Invoice[];
};

export type StripeSubscription = {
  id: string; status: string; start_date: number; collection_method: string; cancel_at: number | null; cancel_at_period_end: boolean;
  items: { data: { id: string; quantity?: number; current_period_end?: number; price: { id: string } }[] };
};
export type StripeInvoice = {
  id: string; number: string | null; created: number; total: number; status: string | null; due_date: number | null; hosted_invoice_url: string | null;
};

// The contract in force. A first card payment that never went through ("incomplete") is not one.
const LIVE = ["active", "trialing", "past_due", "unpaid", "paused"];
export const liveSubscription = (subs: StripeSubscription[]) => subs.find((s) => LIVE.includes(s.status)) ?? null;

const iso = (sec: number | null | undefined) => (sec ? new Date(sec * 1000).toISOString() : null);

export function toSubscription(s: StripeSubscription): Contract {
  const item = s.items.data[0];
  const nextAt = iso(item?.current_period_end);
  return {
    status: s.status === "active" || s.status === "trialing" ? "active" : "past_due",
    method: s.collection_method === "send_invoice" ? "bank" : "card",
    quantity: item?.quantity ?? 1,
    startedAt: iso(s.start_date),
    nextAt,
    endsAt: iso(s.cancel_at) ?? (s.cancel_at_period_end ? nextAt : null),
  };
}

// Drafts are left out: Stripe may still change them
export function toInvoices(list: StripeInvoice[], now = Date.now()): Invoice[] {
  return list.filter((i) => i.status && i.status !== "draft").map((i) => ({
    id: i.id, number: i.number, at: iso(i.created)!, amount: i.total, dueAt: iso(i.due_date), url: i.hosted_invoice_url,
    status: i.status === "paid" ? "paid" : i.status === "void" ? "void"
      : i.status === "uncollectible" || (i.due_date && i.due_date * 1000 < now) ? "overdue" : "open",
  }));
}

// ---------- The operator's list of all companies (functions/operator) ----------
export type CompanyRow = {
  id: string; name: string; since: string; employees: number;
  state: "overdue" | "none" | "ended" | "ending" | "active"; // none = using the app without a contract
  contract: Contract | null;
  monthly: number; // what is billed; without a contract, what it would be
  unpaid: number; // issued and not paid yet
  dueAt: string | null; // the earliest due date among those
  stripeUrl: string | null;
};
export type Overview = { ready: boolean; unitAmount: number; rows: CompanyRow[] };

export function toCompanyRow(
  c: Pick<CompanyRow, "id" | "name" | "since" | "employees" | "stripeUrl">, unitAmount: number,
  subs: StripeSubscription[], openInvoices: StripeInvoice[], now = Date.now(),
): CompanyRow {
  const live = liveSubscription(subs);
  const contract = live && toSubscription(live);
  const open = toInvoices(openInvoices, now);
  const overdue = contract?.status === "past_due" || open.some((i) => i.status === "overdue");
  return {
    ...c, contract,
    state: overdue ? "overdue" : contract ? (contract.endsAt ? "ending" : "active") : subs.some((s) => s.status === "canceled") ? "ended" : "none",
    monthly: unitAmount * (contract?.quantity ?? Math.max(1, c.employees)),
    unpaid: open.reduce((s, i) => s + i.amount, 0),
    dueAt: open.map((i) => i.dueAt).filter((d) => d != null).sort()[0] ?? null,
  };
}
