// For the operator of this service only (table public.operators), not for customers:
// every company with its headcount and where its contract stands. No employee names or study data.
import { type CompanyRow, type Overview, type StripeInvoice, type StripeSubscription, toCompanyRow, UNIT_AMOUNT } from "../_shared/core/billing.ts";
import { operator, serve } from "../_shared/http.ts";
import { employeeCount, PRICE, stripe, stripeAll, stripeDashboard, stripeReady } from "../_shared/stripe.ts";

serve(async (req, _body, db) => {
  await operator(req, db);
  const [{ data: companies, error }, { data: billing, error: billingError }] = await Promise.all([
    db.from("companies").select("id, name, created_at").order("created_at"),
    db.from("company_billing").select("company_id, stripe_customer_id"),
  ]);
  if (error || billingError) throw new Error((error ?? billingError)!.message);
  const [unitAmount, subs, invoices, counts] = await Promise.all([
    stripeReady ? stripe<{ unit_amount: number }>("GET", `prices/${PRICE}`).then((p) => p.unit_amount) : UNIT_AMOUNT,
    stripeReady ? stripeAll<StripeSubscription & { customer: string }>("subscriptions", { status: "all" }) : [],
    stripeReady ? stripeAll<StripeInvoice & { customer: string }>("invoices", { status: "open" }) : [],
    Promise.all(companies!.map((c) => employeeCount(db, c.id))),
  ]);
  const customer = new Map(billing!.map((b) => [b.company_id, b.stripe_customer_id as string]));
  const rows: CompanyRow[] = companies!.map((c, i) => {
    const id = customer.get(c.id);
    return toCompanyRow({ id: c.id, name: c.name, since: c.created_at, employees: counts[i], stripeUrl: id ? stripeDashboard(id) : null },
      unitAmount, subs.filter((s) => s.customer === id), invoices.filter((v) => v.customer === id));
  });
  return { ready: stripeReady, unitAmount, rows } satisfies Overview;
});
