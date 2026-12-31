create table public.story_shares (
  id uuid primary key default gen_random_uuid(),
  story_id uuid not null references public.stories(id) on delete cascade,
  owner_id text not null references auth."user"(id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  passphrase_salt text,
  passphrase_hash text,
  open_limit smallint not null check (open_limit between 1 and 10),
  opens_used smallint not null default 0 check (opens_used between 0 and open_limit),
  failed_attempts smallint not null default 0 check (failed_attempts between 0 and 5),
  locked_until timestamptz,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  check ((passphrase_salt is null) = (passphrase_hash is null))
);

create index story_shares_owner_created_idx on public.story_shares (owner_id, created_at desc);
create index story_shares_story_active_idx on public.story_shares (story_id, expires_at desc)
  where revoked_at is null;

alter table public.story_shares enable row level security;
revoke all on public.story_shares from anon, authenticated;
grant select, insert, update, delete on public.story_shares to service_role;

create table public.story_share_sessions (
  id uuid primary key default gen_random_uuid(),
  share_id uuid not null references public.story_shares(id) on delete cascade,
  session_hash text not null unique check (session_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index story_share_sessions_expiry_idx on public.story_share_sessions (expires_at);
alter table public.story_share_sessions enable row level security;
revoke all on public.story_share_sessions from anon, authenticated;
grant select, insert, update, delete on public.story_share_sessions to service_role;

create function public.claim_story_share(
  p_share_id uuid,
  p_token_hash text,
  p_session_hash text,
  p_session_expires_at timestamptz
) returns boolean
language plpgsql
as $$
begin
  update public.story_shares
  set opens_used = opens_used + 1,
      failed_attempts = 0,
      locked_until = null
  where id = p_share_id
    and token_hash = p_token_hash
    and revoked_at is null
    and expires_at > now()
    and (locked_until is null or locked_until <= now())
    and opens_used < open_limit
    and p_session_expires_at > now()
    and p_session_expires_at <= expires_at;

  if not found then
    return false;
  end if;

  insert into public.story_share_sessions (share_id, session_hash, expires_at)
  values (p_share_id, p_session_hash, p_session_expires_at);
  return true;
end;
$$;

create function public.record_story_share_failure(
  p_share_id uuid,
  p_token_hash text
) returns void
language sql
as $$
  update public.story_shares
  set failed_attempts = least(failed_attempts + 1, 5),
      locked_until = case when failed_attempts + 1 >= 5 then now() + interval '5 minutes' else locked_until end
  where id = p_share_id
    and token_hash = p_token_hash
    and revoked_at is null
    and expires_at > now();
$$;

revoke all on function public.claim_story_share(uuid, text, text, timestamptz) from public, anon, authenticated;
revoke all on function public.record_story_share_failure(uuid, text) from public, anon, authenticated;
grant execute on function public.claim_story_share(uuid, text, text, timestamptz) to service_role;
grant execute on function public.record_story_share_failure(uuid, text) to service_role;
