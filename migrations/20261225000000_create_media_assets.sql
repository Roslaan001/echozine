create table public.media_assets (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null references auth."user"(id) on delete cascade default auth.uid(),
  object_key text not null unique,
  content_type text not null check (content_type in ('image/jpeg', 'image/png', 'image/webp', 'audio/webm', 'audio/mp4', 'audio/ogg')),
  size_bytes integer not null check (size_bytes between 1 and 10485760),
  created_at timestamptz not null default now()
);

alter table public.media_assets enable row level security;
create policy "create_own_media_asset" on public.media_assets for insert to authenticated
  with check ((select auth.uid()) = owner_id);
create policy "read_own_or_public_story_media" on public.media_assets for select to anon, authenticated
  using (
    owner_id = (select auth.uid())
    or exists (
      select 1 from public.stories s
      where s.is_public
        and (s.media @> jsonb_build_array(media_assets.id::text)
          or s.narration_audio = media_assets.id::text)
    )
  );
create policy "delete_own_media_asset" on public.media_assets for delete to authenticated
  using ((select auth.uid()) = owner_id);
grant select on public.media_assets to anon, authenticated;
grant insert, delete on public.media_assets to authenticated;
