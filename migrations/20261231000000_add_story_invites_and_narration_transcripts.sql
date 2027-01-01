alter table public.story_shares
  add column invitee_email text check (invitee_email is null or (invitee_email = lower(invitee_email) and char_length(invitee_email) between 3 and 254));

create table public.story_share_invites (
  share_id uuid primary key references public.story_shares(id) on delete cascade,
  invitee_email text not null check (invitee_email = lower(invitee_email) and char_length(invitee_email) between 3 and 254),
  created_at timestamptz not null default now()
);

alter table public.story_share_invites enable row level security;
revoke all on public.story_share_invites from anon, authenticated;
grant select on public.story_share_invites to authenticated;
grant select, insert, update, delete on public.story_share_invites to service_role;
create policy "read_verified_story_invite" on public.story_share_invites for select to authenticated
  using (
    invitee_email = lower((select auth.email()))
    and coalesce(((select auth.jwt())->>'email_verified')::boolean, false)
  );

alter table public.stories
  add column narration_transcript text not null default '' check (char_length(narration_transcript) <= 12000);
