// The few Stripe calls the app needs, and the company's customer and headcount.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { liveSubscription, type StripeSubscription } from "./core/billing.ts";

// BIZ_: takken-drill.com keeps its own STRIPE_* secrets (and a "billing" function) in the same project
const KEY = Deno.env.get("BIZ_STRIPE_SECRET_KEY") ?? "";
export const PRICE = Deno.env.get("BIZ_STRIPE_PRICE_ID") ?? "";
export const stripeReady = !!KEY && !!PRICE;

type Params = { [k: string]: string | number | boolean | undefined | string[] | Params | Params[] };

// { items: [{ price: "x" }] } -> items[0][price]=x
function form(p: Params, prefix = "", out = new URLSearchParams()): URLSearchParams {
  for (const [k, v] of Object.entries(p)) {
    const name = prefix ? `${prefix}[${k}]` : k;
    if (v === undefined) continue;
    if (typeof v === "object") form(v as unknown as Params, name, out);
    else out.append(name, String(v));
  }
  return out;
}

export async function stripe<T>(method: "GET" | "POST", path: string, params: Params = {}, idempotencyKey?: string): Promise<T> {
  const body = form(params);
  const res = await fetch(`https://api.stripe.com/v1/${path}${method === "GET" && body.size ? `?${body}` : ""}`, {
    method,
    headers: { Authorization: `Bearer ${KEY}`, "Stripe-Version": "2025-03-31.basil", ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}) },
    body: method === "POST" ? body : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`Stripe: ${data.error?.message ?? res.status}`);
  return data as T;
}

export type List<T> = { data: T[]; has_more?: boolean };

// Every page of a list
export async function stripeAll<T extends { id: string }>(path: string, params: Params): Promise<T[]> {
  const out: T[] = [];
  for (;;) {
    const page = await stripe<List<T>>("GET", path, { ...params, limit: 100, starting_after: out.at(-1)?.id });
    out.push(...page.data);
    if (!page.has_more || !page.data.length) return out;
  }
}

export const stripeDashboard = (customer: string) => `https://dashboard.stripe.com/${/^.k_test_/.test(KEY) ? "test/" : ""}customers/${customer}`;

export async function employeeCount(db: SupabaseClient, companyId: string): Promise<number> {
  const { count, error } = await db.from("company_members").select("user_id", { count: "exact", head: true }).eq("company_id", companyId).eq("role", "employee");
  if (error || count == null) throw new Error(error?.message ?? "could not count employees");
  return count;
}

export async function customerOf(db: SupabaseClient, companyId: string): Promise<string | null> {
  const { data, error } = await db.from("company_billing").select("stripe_customer_id").eq("company_id", companyId).maybeSingle();
  if (error) throw new Error(error.message);
  return data?.stripe_customer_id ?? null;
}

// The contract in force, with its headcount brought up to date. A change is not charged part-way
// through a month (proration none): the next invoice is for the headcount at that time.
export async function currentSubscription(customer: string, employees: number): Promise<StripeSubscription | null> {
  const sub = liveSubscription((await stripe<List<StripeSubscription>>("GET", "subscriptions", { customer, status: "all", limit: 20 })).data);
  const item = sub?.items.data[0];
  const seats = Math.max(1, employees);
  if (!sub || !item || item.quantity === seats) return sub;
  return stripe<StripeSubscription>("POST", `subscriptions/${sub.id}`, { items: [{ id: item.id, quantity: seats }], proration_behavior: "none" });
}

// Called when someone joins or leaves. Billing trouble must never stop that.
export async function syncHeadcount(db: SupabaseClient, companyId: string) {
  if (!stripeReady) return;
  try {
    const customer = await customerOf(db, companyId);
    if (customer) await currentSubscription(customer, await employeeCount(db, companyId));
  } catch (e) { console.error("headcount sync", e); }
}
