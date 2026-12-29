# Takken Drill for Business

**See how employees really study. Pay exam fees and pass bonuses the way you already pay your staff.**

Real-estate companies in Japan must have at least one licensed *Takken* (宅地建物取引士) holder for every five employees, and only licensed staff may explain key contract terms to customers. Companies therefore pay their employees' exam fees and course costs — yet in 2025 only 18.7% of 245,462 candidates passed, and most company-funded candidates never seriously studied.

Takken Drill for Business changes the deal:

- Employees who **study genuinely** get the exam fee reimbursed, **pass or fail**.
- Employees who **pass** get a bonus.
- Employees who did not study pay the fee themselves.

Each employee's study log is checked against the company's award rules: study time, and accuracy and time per question together (high accuracy at a few seconds per question means memorized answers, not study). The app proposes who gets what; an HR admin approves, and the approved awards are exported as a **CSV for the company's payment method**: added to the salary (the default), a separate bank transfer, cash, or PayPal. The app never moves money or stores bank accounts; employees are matched by the company's own employee numbers. Sales page: https://takken-drill.com/business/

> The PayPal AI Hackathon version (Claude judging, PayPal Payouts and Subscriptions) is kept in the git history up to commit `81a1072`.

## Architecture

```
React + TypeScript + AG Grid (Vite, Cloudflare Workers static assets, biz.takken-drill.com)
   │  Supabase Auth (Google, or a one-time code by email; no passwords)
   │  Postgres with row-level security (company isolation, consent before any answer is recorded)
   ▼
Supabase Edge Functions (Deno)
   dashboard   accuracy & speed per employee, the proposed award, decisions, exports
   awards      approve / edit / self-pay / payment CSV export / exam result / follow-up message
   invite      invite employees
   biz-billing the company's monthly fee through Stripe (card or bank transfer); only the Stripe customer id is stored
   operator    for the operator of this service: every company's headcount and contract status (/?operator)
```

The Supabase project is shared with takken-drill.com (its tables: `progress`, `inquiries`, `memberships`); this app's tables are in [`supabase/schema.sql`](supabase/schema.sql).

Pure logic shared by the browser and the functions lives in [`supabase/functions/_shared/core`](supabase/functions/_shared/core):

- accuracy and speed metrics
- exam constants and the pass-pace diagnosis
- award rules and the checks that turn a study log into a proposal (`signals.ts` `propose`): below the minimum study time → self-pay; a suspicious pattern (too fast for the accuracy, guessing, a last-minute spike) → follow-up; otherwise → proposed at the rule amounts

### Employee study app

Employees study in the full takken-drill.com study app (drill, review, schedule, stats, mock exams), served from [`public/study/`](public/study/) inside the employee screen.

- [`scripts/import-study-app.py`](scripts/import-study-app.py) copies it from the takken-drill.com source and removes ads, plans and login. Run `python3 scripts/import-study-app.py <path to prototype>`.
- [`public/study/bridge.js`](public/study/bridge.js) reports every answer to the surrounding app, which records it in `attempts`.
- Each answer has a `mode`: `four` (timed 4-choice drill), `ox` (one true/false statement) or `mock` (mock exam, no per-question time). Only `four` answers count for seconds per question; `ox` answers do not count for accuracy.

## Try it

### Offline demo (no accounts needed)

```bash
npm install
npm run dev   # http://localhost:5180
```

- With no Supabase settings, the app runs entirely in the browser with 25 fictional employees ([`scripts/seed.ts`](scripts/seed.ts) builds them).

### Live setup

The app runs on the takken-drill.com Supabase project (`pdephinhorjcolypxtcz`).

1. **Tables.** Paste [`supabase/schema.sql`](supabase/schema.sql) into the project's SQL Editor and run it. It only touches this app's tables, and can be run again.
2. **Auth.** In Authentication → URL Configuration, add `https://biz.takken-drill.com` and `https://biz.takken-drill.com/**` to the redirect URLs (Google sign-in returns there, some with `?invite=…`). The Google and Email providers must be enabled. Invitations and sign-in codes are sent by our functions through the `SMTP_USER` / `SMTP_PASS` secrets, which takken-drill.com also uses, because Supabase's built-in mailer only delivers to the project team.
3. **Edge Function secrets.** Copy [`supabase/functions/.env.example`](supabase/functions/.env.example) to `supabase/functions/.env`, then run `supabase secrets set --env-file supabase/functions/.env`. `ALLOWED_ORIGINS` must list every URL the frontend is served from, or the browser blocks the function calls (CORS).
4. **Deploy the functions.** `supabase link --project-ref pdephinhorjcolypxtcz`, then `supabase functions deploy dashboard awards invite login-code biz-billing operator`.
   - **Stripe.** Create a recurring monthly JPY price per employee, save the customer portal settings (card change and cancellation on, quantity changes off), enable bank transfers, and turn on invoice emails. Set `BIZ_STRIPE_SECRET_KEY` and `BIZ_STRIPE_PRICE_ID` (the `STRIPE_*` secrets and the `billing` and `stripe-webhook` functions in this project belong to takken-drill.com: never overwrite them); until then the billing page says sign-up is not available yet. Invoices, contracts and headcount are read from or written to Stripe directly, so no webhook is needed.
   - **Operator page.** `/?operator` lists all companies. Add yourself with the `insert into public.operators` line in `supabase/schema.sql`.
5. **Frontend.** The public Supabase URL and anon key of the takken-drill.com project are in `.env.production`; do not also set `VITE_*` build variables in Cloudflare, they would override it. Run `npm run build` and deploy `dist/` (Cloudflare Workers connected to this repository; build command `npm run build`, output `dist`, `NODE_VERSION=22`).
6. **A customer company.** `node scripts/create-company.ts "<company name>" <admin email> "<admin name>"` (needs `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` and `SITE_URL` in the environment). The admin then invites employees from the app.

### Tests

```bash
npm test            # metrics, exam rules, award rules and proposals
npx tsc -b          # frontend types
cd supabase/functions && npx deno check */index.ts
```

## Data and privacy

- **Exam questions:** the practice questions are the authors' own original questions ([`src/data/questions.json`](src/data/questions.json)), based on laws as of October 2026. No past exam questions are included in this repository; the study app loads them, and mock exams 2–5, from takken-drill.com when it opens.
- **Demo people:** all employees in the demo are fictional ([`scripts/seed.ts`](scripts/seed.ts)).
- **Consent:** employees must consent before any answer or textbook reading is recorded. They see their company's award rules and their own figures.

## Sources

- Real Estate Transaction Improvement Organization (RETIO), *Results of the 2025 (Reiwa 7) Takken exam*: 245,462 candidates, 18.7% pass rate, ¥8,200 exam fee.

## License

[MIT](LICENSE)
