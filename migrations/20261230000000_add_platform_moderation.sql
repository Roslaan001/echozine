create table public.platform_moderators (
  user_id text primary key references auth."user"(id) on delete cascade,
  added_at timestamptz not null default now()
);

alter table public.platform_moderators enable row level security;
create policy "moderators can read their own access" on public.platform_moderators for select to authenticated
  using (user_id = (select auth.uid()));
grant select on public.platform_moderators to authenticated;

alter table public.story_reports
  add column status text not null default 'open' check (status in ('open', 'reviewed', 'actioned')),
  add column reviewed_at timestamptz,
  add column reviewed_by text references auth."user"(id) on delete set null;

create policy "platform moderators can read all story reports" on public.story_reports for select to authenticated
  using (exists (
    select 1 from public.platform_moderators m where m.user_id = (select auth.uid())
  ));
create policy "platform moderators can update story reports" on public.story_reports for update to authenticated
  using (exists (
    select 1 from public.platform_moderators m where m.user_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from public.platform_moderators m where m.user_id = (select auth.uid())
  ));
grant update on public.story_reports to authenticated;

create policy "platform moderators can read reported stories" on public.stories for select to authenticated
  using (exists (
    select 1 from public.platform_moderators m where m.user_id = (select auth.uid())
  ));
create policy "platform moderators can update reported stories" on public.stories for update to authenticated
  using (exists (
    select 1 from public.platform_moderators m where m.user_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from public.platform_moderators m where m.user_id = (select auth.uid())
  ));
