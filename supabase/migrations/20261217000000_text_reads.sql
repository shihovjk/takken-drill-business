-- Textbook chapters each employee read to the end (takken-drill.com/text/, opened from the employee app).
-- A company can require a number of chapters for the exam fee (companies.rules.minTextChapters, 0 = off).
create table public.text_reads (
  company_id uuid not null references public.companies (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  chapter text not null check (chapter ~ '^[a-z]+/[a-z0-9-]+$'), -- e.g. gyoho/hasshu-seigen
  title text not null default '' check (length(title) <= 200),
  seconds integer not null check (seconds >= 0),
  read_at timestamptz not null default now(),
  primary key (company_id, user_id, chapter)
);

alter table public.text_reads enable row level security;
grant select on public.text_reads to authenticated;
grant insert (company_id, user_id, chapter, title, seconds) on public.text_reads to authenticated;

create policy "read own text reads, admins read all" on public.text_reads for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin(company_id));
create policy "record own text reads after consent" on public.text_reads for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (
    select 1 from public.consents c where c.company_id = text_reads.company_id and c.user_id = (select auth.uid())));
