-- Takken Drill for Business: tables and row-level security.
-- Lives in the same Supabase project as takken-drill.com (its tables: progress, inquiries, memberships).
-- Paste this whole file into the SQL Editor of that project and Run. Safe to run again.
-- It only creates and grants on the tables below: never "all tables in schema public".
--
-- The browser reads through RLS and writes only its own answers, reading log and consent, and the
-- company rules (admins). Award decisions and invitations go through Edge Functions (service role).

-- ---------- Companies and people ----------
create table if not exists public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  -- Award rules (see supabase/functions/_shared/core/award.ts AwardRules)
  rules jsonb not null default '{"currency":"JPY","examFee":8200,"examFeeOnlyIfPassed":false,"passBonus":30000,"minMinutes":600,"minTextChapters":0,"payMethod":"payroll"}',
  created_at timestamptz not null default now()
);

create table if not exists public.company_members (
  company_id uuid not null references public.companies (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('admin', 'employee')),
  display_name text not null,
  department text,
  exam_result text not null default 'pending' check (exam_result in ('pending', 'passed', 'failed')),
  joined_at timestamptz not null default now(),
  primary key (company_id, user_id)
);
create index if not exists company_members_user_id_idx on public.company_members (user_id);

create table if not exists public.invitations (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  email text not null,
  role text not null default 'employee' check (role in ('admin', 'employee')),
  display_name text not null,
  department text,
  token uuid not null unique default gen_random_uuid(),
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days',
  accepted_at timestamptz
);

-- Consent to share study data with the employer. Answers are not recorded without it.
create table if not exists public.consents (
  company_id uuid not null references public.companies (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  version text not null,
  agreed_at timestamptz not null default now(),
  primary key (company_id, user_id)
);

-- ---------- Study log ----------
-- One row per answered question: the source of the accuracy and speed figures.
--   four : a 4-choice question in the drill (timed per question)
--   ox   : one true/false statement (about 30 s each, so not compared with 4-choice speed)
--   mock : a question in a 2-hour mock exam (no per-question time)
create table if not exists public.attempts (
  id bigint generated always as identity primary key,
  company_id uuid not null references public.companies (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  question_id text not null,
  category text not null check (category in ('gyoho', 'kenri', 'seigen', 'zei')),
  choice smallint not null,
  correct boolean not null,
  ms integer check (ms >= 0),
  mode text not null default 'four' check (mode in ('four', 'ox', 'mock')),
  answered_at timestamptz not null default now()
);
create index if not exists attempts_company_user_time_idx on public.attempts (company_id, user_id, answered_at);

-- Textbook chapters each employee read to the end (takken-drill.com/text/, opened from the employee app).
-- A company can require a number of chapters for the exam fee (companies.rules.minTextChapters, 0 = off).
create table if not exists public.text_reads (
  company_id uuid not null references public.companies (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  chapter text not null check (chapter ~ '^[a-z]+/[a-z0-9-]+$'), -- e.g. gyoho/hasshu-seigen
  title text not null default '' check (length(title) <= 200),
  seconds integer not null check (seconds >= 0),
  read_at timestamptz not null default now(),
  primary key (company_id, user_id, chapter)
);

-- Follow-up messages from the admin to an employee
create table if not exists public.messages (
  id bigint generated always as identity primary key,
  company_id uuid not null references public.companies (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade, -- recipient
  sender_id uuid references auth.users (id),
  body text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz
);

-- ---------- Awards ----------
-- Until an admin decides, the proposal is computed from the study log on the fly
-- (supabase/functions/_shared/core/signals.ts propose). A row here is a decision:
--   approved (to be paid) -> exported (in a payment CSV)   |   self_pay (the employee pays the exam fee)
create table if not exists public.award_exports (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  total integer not null,
  count integer not null,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now()
);

create table if not exists public.awards (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  cycle text not null, -- exam year, e.g. '2026'
  exam_fee integer not null default 0,
  pass_bonus integer not null default 0,
  currency text not null default 'JPY',
  status text not null check (status in ('approved', 'self_pay', 'exported')),
  flags text[] not null default '{}', -- the checks that held when it was decided (signals.ts FlagCode)
  edited_note text, -- why the admin changed the proposed amount
  confirmed_by uuid references auth.users (id),
  confirmed_at timestamptz not null default now(),
  export_id uuid references public.award_exports (id),
  updated_at timestamptz not null default now(),
  unique (company_id, user_id, cycle)
);

-- ---------- Payment ----------
-- Added after the first version of this file, so "create table if not exists" above would skip them.
-- How awards are paid is companies.rules.payMethod (supabase/functions/_shared/core/payout.ts); each
-- export keeps the method it was made with. Bank accounts are never stored: employee_no is the
-- company's own number, which its payroll software or bank already ties to an account.
alter table public.company_members add column if not exists employee_no text check (employee_no <> '' and length(employee_no) <= 30);
alter table public.invitations add column if not exists employee_no text check (employee_no <> '' and length(employee_no) <= 30);
create unique index if not exists company_members_employee_no_idx on public.company_members (company_id, employee_no);
alter table public.award_exports add column if not exists method text not null default 'payroll' check (method in ('payroll', 'bank', 'cash', 'paypal'));
alter table public.awards add column if not exists pay_method text check (pay_method in ('payroll', 'bank', 'cash', 'paypal')); -- set when exported

-- The company's monthly fee is handled by Stripe. We keep only its customer number there: no card,
-- bank account, contract or invoice is stored here. Only the Edge Functions may read it.
create table if not exists public.company_billing (
  company_id uuid primary key references public.companies (id) on delete cascade,
  stripe_customer_id text not null unique,
  created_at timestamptz not null default now()
);
alter table public.company_billing enable row level security;
revoke all on public.company_billing from anon, authenticated;
grant all on public.company_billing to service_role;

-- Who runs this service and may see the list of all companies (biz.takken-drill.com/?operator).
-- Nobody can add themselves: add a person here, in the SQL Editor, once they have an account.
--   insert into public.operators select id from auth.users where email = '<your email>';
create table if not exists public.operators (
  user_id uuid primary key references auth.users (id) on delete cascade
);
alter table public.operators enable row level security;
revoke all on public.operators from anon, authenticated;
grant select on public.operators to service_role;

-- ---------- Sign-in codes ----------
-- Requests from the last hour only, to limit how many emails one address can be sent (functions/login-code)
create table if not exists public.login_requests (
  email text not null,
  sent_at timestamptz not null default now()
);
create index if not exists login_requests_email_idx on public.login_requests (email);
alter table public.login_requests enable row level security;
revoke all on public.login_requests from anon, authenticated;

-- 'ok' = send a code, 'unknown' = not registered (say nothing to the person), 'wait' = too many requests
create or replace function public.request_login_code(addr text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  addr := lower(trim(addr));
  perform pg_advisory_xact_lock(hashtext('login:' || addr));
  delete from public.login_requests where sent_at < now() - interval '1 hour';
  if (select count(*) >= 5 or coalesce(max(sent_at) > now() - interval '1 minute', false) from public.login_requests where email = addr) then
    return 'wait';
  end if;
  insert into public.login_requests (email) values (addr);
  if exists (select 1 from public.invitations i where i.email = addr and i.accepted_at is null and i.expires_at > now())
    or exists (select 1 from auth.users u where lower(u.email) = addr
      and (exists (select 1 from public.company_members m where m.user_id = u.id) or exists (select 1 from public.operators o where o.user_id = u.id)))
  then return 'ok'; end if;
  return 'unknown';
end $$;
revoke execute on function public.request_login_code(text) from public, anon, authenticated;
grant execute on function public.request_login_code(text) to service_role;

-- ---------- Employees who leave ----------
-- Removes them and everything about their study. Awards stay as the company's payment record, so the
-- name, department and employee number are copied onto them (a CSV can still be downloaded again).
-- Their sign-in account is left alone: takken-drill.com uses the same accounts.
alter table public.awards add column if not exists left_name text;
alter table public.awards add column if not exists left_department text;
alter table public.awards add column if not exists left_employee_no text;

create or replace function public.remove_employee(cid uuid, uid uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare m public.company_members;
begin
  select * into m from public.company_members where company_id = cid and user_id = uid and role = 'employee' for update;
  if not found then return 'not found'; end if;
  -- Approved but not paid yet: the admin has to export it first
  if exists (select 1 from public.awards where company_id = cid and user_id = uid and status = 'approved') then return 'unpaid award'; end if;
  update public.awards set left_name = m.display_name, left_department = m.department, left_employee_no = m.employee_no
    where company_id = cid and user_id = uid;
  delete from public.attempts where company_id = cid and user_id = uid;
  delete from public.text_reads where company_id = cid and user_id = uid;
  delete from public.messages where company_id = cid and user_id = uid;
  delete from public.consents where company_id = cid and user_id = uid;
  delete from public.invitations where company_id = cid and email = (select lower(u.email) from auth.users u where u.id = uid);
  delete from public.company_members where company_id = cid and user_id = uid;
  return 'removed';
end $$;
revoke execute on function public.remove_employee(uuid, uuid) from public, anon, authenticated;
grant execute on function public.remove_employee(uuid, uuid) to service_role;

-- ---------- Access rules ----------
create or replace function public.is_member(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.company_members m where m.company_id = cid and m.user_id = (select auth.uid()))
$$;
create or replace function public.is_admin(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.company_members m where m.company_id = cid and m.user_id = (select auth.uid()) and m.role = 'admin')
$$;
revoke execute on function public.is_member(uuid), public.is_admin(uuid) from public, anon;
grant execute on function public.is_member(uuid), public.is_admin(uuid) to authenticated, service_role;

alter table public.companies enable row level security;
alter table public.company_members enable row level security;
alter table public.invitations enable row level security;
alter table public.consents enable row level security;
alter table public.attempts enable row level security;
alter table public.text_reads enable row level security;
alter table public.messages enable row level security;
alter table public.award_exports enable row level security;
alter table public.awards enable row level security;

revoke all on public.companies, public.company_members, public.invitations, public.consents, public.attempts,
  public.text_reads, public.messages, public.award_exports, public.awards from anon, authenticated;
grant select on public.companies, public.company_members, public.invitations, public.consents, public.attempts,
  public.text_reads, public.messages, public.award_exports, public.awards to authenticated;
grant update (name, rules) on public.companies to authenticated;
grant update (exam_result, department, display_name, employee_no) on public.company_members to authenticated;
grant insert, delete on public.invitations to authenticated;
grant insert on public.consents to authenticated;
grant insert (company_id, user_id, question_id, category, choice, correct, ms, mode, answered_at) on public.attempts to authenticated;
grant insert (company_id, user_id, chapter, title, seconds) on public.text_reads to authenticated;
grant update (read_at) on public.messages to authenticated;
-- The Edge Functions use the service role
grant all on public.companies, public.company_members, public.invitations, public.consents, public.attempts,
  public.text_reads, public.messages, public.award_exports, public.awards to service_role;
grant usage, select on sequence public.attempts_id_seq, public.messages_id_seq to service_role;

drop policy if exists "members read their company" on public.companies;
create policy "members read their company" on public.companies for select to authenticated using (public.is_member(id));
drop policy if exists "admins edit their company" on public.companies;
create policy "admins edit their company" on public.companies for update to authenticated
  using (public.is_admin(id)) with check (public.is_admin(id));

drop policy if exists "read own membership, admins read all" on public.company_members;
create policy "read own membership, admins read all" on public.company_members for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin(company_id));
drop policy if exists "admins edit members" on public.company_members;
create policy "admins edit members" on public.company_members for update to authenticated
  using (public.is_admin(company_id)) with check (public.is_admin(company_id));

drop policy if exists "admins manage invitations" on public.invitations;
create policy "admins manage invitations" on public.invitations for all to authenticated
  using (public.is_admin(company_id)) with check (public.is_admin(company_id));

drop policy if exists "read own consent, admins read all" on public.consents;
create policy "read own consent, admins read all" on public.consents for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin(company_id));
drop policy if exists "give own consent" on public.consents;
create policy "give own consent" on public.consents for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_member(company_id));

drop policy if exists "read own answers, admins read all" on public.attempts;
create policy "read own answers, admins read all" on public.attempts for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin(company_id));
drop policy if exists "record own answers after consent" on public.attempts;
create policy "record own answers after consent" on public.attempts for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (
    select 1 from public.consents c where c.company_id = attempts.company_id and c.user_id = (select auth.uid())));

drop policy if exists "read own text reads, admins read all" on public.text_reads;
create policy "read own text reads, admins read all" on public.text_reads for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin(company_id));
drop policy if exists "record own text reads after consent" on public.text_reads;
create policy "record own text reads after consent" on public.text_reads for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (
    select 1 from public.consents c where c.company_id = text_reads.company_id and c.user_id = (select auth.uid())));

drop policy if exists "read own messages, admins read all" on public.messages;
create policy "read own messages, admins read all" on public.messages for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin(company_id));
drop policy if exists "mark own messages read" on public.messages;
create policy "mark own messages read" on public.messages for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

drop policy if exists "admins read exports" on public.award_exports;
create policy "admins read exports" on public.award_exports for select to authenticated using (public.is_admin(company_id));

drop policy if exists "read own award, admins read all" on public.awards;
create policy "read own award, admins read all" on public.awards for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin(company_id));
