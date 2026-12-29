drop policy "read_own_or_public_story_media" on public.media_assets;
create policy "read_own_or_public_story_media" on public.media_assets for select to anon, authenticated
  using (
    owner_id = (select auth.uid())
    or exists (
      select 1 from public.stories s
      where (s.is_public or s.owner_id = (select auth.uid()))
        and (s.media @> jsonb_build_array(media_assets.id::text)
          or s.narration_audio = media_assets.id::text)
    )
    or exists (
      select 1 from public.story_replies r
      join public.stories s on s.id = r.story_id
      where (s.is_public or s.owner_id = (select auth.uid()))
        and r.audio_data = media_assets.id::text
    )
  );
