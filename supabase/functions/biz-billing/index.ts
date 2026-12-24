// The company's contract for this app, paid through Stripe (admins only).
//   status  {}           : contract, headcount and invoices, read live from Stripe
//   start   { method }   : "card" -> { url } of Stripe's payment page; "bank" -> monthly invoices by bank transfer
//   portal  {}           : { url } of Stripe's page to change the card, download receipts or cancel
import { type Billing, type StripeInvoice, type StripeSubscription, toInvoices, toSubscription, UNIT_AMOUNT } from "../_shared/core/billing.ts";
import { caller, HttpError, serve } from "../_shared/http.ts";
import { currentSubscription, customerOf, employeeCount, type List, PRICE, stripe, stripeReady } from "../_shared/stripe.ts";

const SITE = Deno.env.get("SITE_URL") ?? "http://localhost:5180";

serve(async (req, body, db) => {
  const me = await caller(req, db, "admin");
  const employees = await employeeCount(db, me.companyId);
  if (!stripeReady) {
    if (body.action !== "status") throw new HttpError(503, "billing not ready");
    return { ready: false, unitAmount: UNIT_AMOUNT, employees, subscription: null, invoices: [] } satisfies Billing;
  }
  const customer = await customerOf(db, me.companyId);

  switch (body.action) {
    case "status": {
      const [price, sub, invoices] = await Promise.all([
        stripe<{ unit_amount: number }>("GET", `prices/${PRICE}`),
        customer ? currentSubscription(customer, employees) : null,
        customer ? stripe<List<StripeInvoice>>("GET", "invoices", { customer, limit: 24 }) : { data: [] },
      ]);
      return { ready: true, unitAmount: price.unit_amount, employees, subscription: sub && toSubscription(sub), invoices: toInvoices(invoices.data) } satisfies Billing;
    }
    case "start": {
      if (body.method !== "card" && body.method !== "bank") throw new HttpError(400, "method");
      const id = customer ?? await newCustomer(me.companyId);
      if (await currentSubscription(id, employees)) throw new HttpError(409, "already subscribed");
      const { data: company } = await db.from("companies").select("name").eq("id", me.companyId).single();
      await stripe("POST", `customers/${id}`, { name: company?.name, email: me.email, preferred_locales: ["ja"] });
      // Close payment pages left open in another tab, so nobody ends up with two contracts
      const open = await stripe<List<{ id: string }>>("GET", "checkout/sessions", { customer: id, status: "open", limit: 20 });
      for (const s of open.data) await stripe("POST", `checkout/sessions/${s.id}/expire`);

      const quantity = Math.max(1, employees);
      if (body.method === "card") {
        const s = await stripe<{ url: string }>("POST", "checkout/sessions", {
          mode: "subscription", customer: id, locale: "ja", line_items: [{ price: PRICE, quantity }], payment_method_types: ["card"],
          subscription_data: { metadata: { company_id: me.companyId } }, success_url: `${SITE}/?billing=done`, cancel_url: `${SITE}/?billing=back`,
        });
        return { url: s.url };
      }
      // A double click sends the same key, so Stripe creates one contract. The key changes once a contract has ended.
      const past = await stripe<List<StripeSubscription>>("GET", "subscriptions", { customer: id, status: "all", limit: 1 });
      const sub = await stripe<{ latest_invoice: string | null }>("POST", "subscriptions", {
        customer: id, items: [{ price: PRICE, quantity }], collection_method: "send_invoice", days_until_due: 30, metadata: { company_id: me.companyId },
        payment_settings: {
          payment_method_types: ["customer_balance"],
          payment_method_options: { customer_balance: { funding_type: "bank_transfer", bank_transfer: { type: "jp_bank_transfer" } } },
        },
      }, `bank-${id}-${past.data[0]?.id ?? "first"}`);
      // Stripe would keep the first invoice as a draft for an hour; issue it now. If this fails, it still goes out then.
      if (sub.latest_invoice) await stripe("POST", `invoices/${sub.latest_invoice}/finalize`, { auto_advance: true }).catch((e) => console.error("finalize", e));
      return { url: null };
    }
    case "portal": {
      if (!customer) throw new HttpError(400, "no contract");
      return { url: (await stripe<{ url: string }>("POST", "billing_portal/sessions", { customer, locale: "ja", return_url: `${SITE}/?billing=back` })).url };
    }
    default:
      throw new HttpError(400, "action");
  }

  async function newCustomer(companyId: string): Promise<string> {
    const c = await stripe<{ id: string }>("POST", "customers", { metadata: { company_id: companyId } }, `customer-${companyId}`);
    const { error } = await db.from("company_billing").upsert({ company_id: companyId, stripe_customer_id: c.id });
    if (error) throw new Error(error.message);
    return c.id;
  }
});
