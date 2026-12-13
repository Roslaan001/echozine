create table public.stories (
  id uuid primary key default gen_random_uuid(),
  owner_id text references auth."user"(id) on delete cascade default auth.uid(),
  author_name text not null check (char_length(author_name) between 1 and 80),
  title text not null check (char_length(title) between 1 and 120),
  context text not null default '' check (char_length(context) <= 180),
  story_text text not null check (char_length(story_text) between 1 and 12000),
  scenes jsonb not null default '[]'::jsonb check (jsonb_typeof(scenes) = 'array'),
  media jsonb not null default '[]'::jsonb check (jsonb_typeof(media) = 'array'),
  narration_audio text,
  is_public boolean not null default false,
  created_at timestamptz not null default now()
);

create index stories_public_created_idx on public.stories (created_at desc) where is_public;
alter table public.stories enable row level security;
create policy "read_public_or_own_story" on public.stories for select to anon, authenticated
  using (is_public or owner_id = (select auth.uid()));
create policy "create_own_story" on public.stories for insert to authenticated
  with check ((select auth.uid()) = owner_id);
create policy "update_own_story" on public.stories for update to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy "delete_own_story" on public.stories for delete to authenticated
  using ((select auth.uid()) = owner_id);
grant select on public.stories to anon, authenticated;
grant insert, update, delete on public.stories to authenticated;

create table public.story_replies (
  id uuid primary key default gen_random_uuid(),
  story_id uuid not null references public.stories(id) on delete cascade,
  owner_id text not null references auth."user"(id) on delete cascade default auth.uid(),
  author_name text not null check (char_length(author_name) between 1 and 80),
  scene_index integer not null check (scene_index >= 0 and scene_index < 20),
  note text not null check (char_length(note) between 1 and 240),
  x smallint not null default 50 check (x between 8 and 92),
  y smallint not null default 50 check (y between 10 and 90),
  audio_data text,
  created_at timestamptz not null default now()
);

create index story_replies_story_scene_idx on public.story_replies (story_id, scene_index, created_at);
alter table public.story_replies enable row level security;
create policy "read_replies_for_visible_story" on public.story_replies for select to anon, authenticated
  using (exists (
    select 1 from public.stories s
    where s.id = story_id and (s.is_public or s.owner_id = (select auth.uid()))
  ));
create policy "create_reply_to_public_story" on public.story_replies for insert to authenticated
  with check (
    (select auth.uid()) = owner_id
    and exists (select 1 from public.stories s where s.id = story_id and s.is_public)
  );
create policy "delete_own_reply" on public.story_replies for delete to authenticated
  using ((select auth.uid()) = owner_id);
grant select on public.story_replies to anon, authenticated;
grant insert, delete on public.story_replies to authenticated;

insert into public.stories
  (id, author_name, title, context, story_text, scenes, media, is_public)
values
  ('9e1cf6ea-7d6d-4c8d-9a7d-63034c4d3e44', 'EchoZine demo', 'Midnight Rain in Kyoto', 'Illustrative demo · Kyoto',
   'A fictional night walk told in four scenes. This is a product demo, not a recorded interview.',
   '[
     {"title":"Lanterns on wet stone","quote":"The alley turns to a mirror when the rain arrives.","body":"Amber light stretches across the street. The city sounds smaller beneath the awning.","ambient":"Soft Rain","mood":"rain"},
     {"title":"A warm counter","quote":"A door opens and the air changes.","body":"Steam rises from a bowl while rain taps against the window.","ambient":"Warm Café","mood":"cafe"},
     {"title":"The last train","quote":"The final carriages drift through the dark.","body":"A distant hum fades, leaving footsteps and rain.","ambient":"Night Drone","mood":"night"},
     {"title":"What the photo misses","quote":"A picture holds the light; a voice brings back the feeling.","body":"EchoZine keeps the images, words, and sound together as one story.","ambient":"Soft Rain","mood":"rain"}
   ]'::jsonb,
   '[]'::jsonb, true);
