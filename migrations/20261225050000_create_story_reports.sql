create table public.story_reports (
  id uuid primary key default gen_random_uuid(),
  story_id uuid not null references public.stories(id) on delete cascade,
  reporter_id text not null references auth."user"(id) on delete cascade default auth.uid(),
  reason text not null check (reason in ('spam', 'harassment', 'copyright', 'privacy', 'other')),
  details text not null default '' check (char_length(details) <= 1000),
  created_at timestamptz not null default now(),
  unique (story_id, reporter_id)
);

create index story_reports_story_created_idx on public.story_reports (story_id, created_at desc);
create index story_reports_reporter_idx on public.story_reports (reporter_id);
alter table public.story_reports enable row level security;
create policy "report_public_story_once" on public.story_reports for insert to authenticated
  with check (
    reporter_id = (select auth.uid())
    and exists (
      select 1 from public.stories s
      where s.id = story_id and s.is_public and s.owner_id is distinct from (select auth.uid())
    )
  );
create policy "read_own_or_received_story_reports" on public.story_reports for select to authenticated
  using (
    reporter_id = (select auth.uid())
    or exists (
      select 1 from public.stories s
      where s.id = story_id and s.owner_id = (select auth.uid())
    )
  );
grant select, insert on public.story_reports to authenticated;
