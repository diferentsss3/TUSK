-- TUSK: схема для Supabase. Выполните целиком в SQL Editor (один раз).

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 40),
  bio text not null default '' check (char_length(bio) <= 500),
  avatar_path text,
  created_at timestamptz not null default now()
);

create table if not exists public.tracks (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  audio_path text not null,
  cover_path text,
  lyrics text check (lyrics is null or char_length(lyrics) <= 20000),
  duration int not null default 0 check (duration between 0 and 7200),
  plays int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists tracks_user_idx on public.tracks(user_id);
create index if not exists tracks_created_idx on public.tracks(created_at desc);
create index if not exists tracks_plays_idx on public.tracks(plays desc);

create table if not exists public.likes (
  user_id uuid not null references public.profiles(id) on delete cascade,
  track_id bigint not null references public.tracks(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, track_id)
);
create index if not exists likes_track_idx on public.likes(track_id);

create table if not exists public.follows (
  follower_id uuid not null references public.profiles(id) on delete cascade,
  artist_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, artist_id),
  check (follower_id <> artist_id)
);
create index if not exists follows_artist_idx on public.follows(artist_id);

create table if not exists public.play_log (
  id bigint generated always as identity primary key,
  track_id bigint not null references public.tracks(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists play_log_idx on public.play_log(created_at, track_id);

-- профиль создаётся автоматически при регистрации
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, name)
  values (new.id, left(coalesce(nullif(trim(new.raw_user_meta_data->>'name'), ''), split_part(new.email, '@', 1)), 40));
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- представления для ленты
create or replace view public.tracks_v with (security_invoker = true) as
  select t.id, t.user_id, t.title, t.audio_path, t.cover_path, t.duration, t.plays, t.created_at,
         (t.lyrics is not null and t.lyrics <> '') as has_lyrics,
         p.name as artist_name, p.avatar_path as artist_avatar,
         (select count(*) from public.likes l where l.track_id = t.id)::int as likes
  from public.tracks t join public.profiles p on p.id = t.user_id;

create or replace view public.artist_stats with (security_invoker = true) as
  select p.id, p.name, p.bio, p.avatar_path,
         count(t.id)::int as cnt, coalesce(sum(t.plays), 0)::int as plays, max(t.created_at) as last_track,
         (select count(*) from public.follows f where f.artist_id = p.id)::int as fans
  from public.profiles p join public.tracks t on t.user_id = p.id
  group by p.id, p.name, p.bio, p.avatar_path;

-- засчёт прослушивания (свои прослушивания не считаются)
create or replace function public.record_play(p_track bigint) returns void
language plpgsql security definer set search_path = public as $$
declare owner uuid;
begin
  select user_id into owner from public.tracks where id = p_track;
  if owner is null or owner = auth.uid() then return; end if;
  update public.tracks set plays = plays + 1 where id = p_track;
  insert into public.play_log (track_id) values (p_track);
end $$;

create or replace function public.trending(p_days int default 7, p_limit int default 30)
returns table (track_id bigint, c bigint)
language sql stable security definer set search_path = public as $$
  select track_id, count(*) as c from public.play_log
  where created_at > now() - make_interval(days => p_days)
  group by track_id order by c desc limit p_limit
$$;

create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  delete from auth.users where id = auth.uid();
end $$;

-- права доступа (минимально необходимые)
alter table public.profiles enable row level security;
alter table public.tracks enable row level security;
alter table public.likes enable row level security;
alter table public.follows enable row level security;
alter table public.play_log enable row level security;

revoke all on public.profiles, public.tracks, public.likes, public.follows, public.play_log from anon, authenticated;
grant select on public.profiles, public.tracks, public.likes, public.follows to anon, authenticated;
grant select on public.tracks_v, public.artist_stats to anon, authenticated;
grant update (name, bio, avatar_path) on public.profiles to authenticated;
grant insert (user_id, title, audio_path, cover_path, lyrics, duration) on public.tracks to authenticated;
grant update (title, lyrics) on public.tracks to authenticated;
grant delete on public.tracks to authenticated;
grant insert, delete on public.likes to authenticated;
grant insert, delete on public.follows to authenticated;
grant execute on function public.record_play(bigint) to anon, authenticated;
grant execute on function public.trending(int, int) to anon, authenticated;
grant execute on function public.delete_my_account() to authenticated;

drop policy if exists "profiles_read" on public.profiles;
drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_read" on public.profiles for select using (true);
create policy "profiles_update_own" on public.profiles for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists "tracks_read" on public.tracks;
drop policy if exists "tracks_insert_own" on public.tracks;
drop policy if exists "tracks_update_own" on public.tracks;
drop policy if exists "tracks_delete_own" on public.tracks;
create policy "tracks_read" on public.tracks for select using (true);
create policy "tracks_insert_own" on public.tracks for insert to authenticated with check (auth.uid() = user_id);
create policy "tracks_update_own" on public.tracks for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "tracks_delete_own" on public.tracks for delete to authenticated using (auth.uid() = user_id);

drop policy if exists "likes_read" on public.likes;
drop policy if exists "likes_insert_own" on public.likes;
drop policy if exists "likes_delete_own" on public.likes;
create policy "likes_read" on public.likes for select using (true);
create policy "likes_insert_own" on public.likes for insert to authenticated with check (auth.uid() = user_id);
create policy "likes_delete_own" on public.likes for delete to authenticated using (auth.uid() = user_id);

drop policy if exists "follows_read" on public.follows;
drop policy if exists "follows_insert_own" on public.follows;
drop policy if exists "follows_delete_own" on public.follows;
create policy "follows_read" on public.follows for select using (true);
create policy "follows_insert_own" on public.follows for insert to authenticated with check (auth.uid() = follower_id);
create policy "follows_delete_own" on public.follows for delete to authenticated using (auth.uid() = follower_id);

-- хранилище файлов (публичное чтение, запись только в свою папку <user_id>/...)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('audio',   'audio',   true, 52428800, array['audio/mpeg','audio/mp4','audio/x-m4a','audio/aac','audio/wav','audio/x-wav','audio/ogg','audio/flac','audio/x-flac']),
  ('covers',  'covers',  true, 5242880,  array['image/jpeg','image/png','image/webp']),
  ('avatars', 'avatars', true, 5242880,  array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "media_insert_own" on storage.objects;
drop policy if exists "media_select_own" on storage.objects;
drop policy if exists "media_delete_own" on storage.objects;
create policy "media_insert_own" on storage.objects for insert to authenticated
  with check (bucket_id in ('audio','covers','avatars') and (storage.foldername(name))[1] = auth.uid()::text);
create policy "media_select_own" on storage.objects for select to authenticated
  using (bucket_id in ('audio','covers','avatars') and (storage.foldername(name))[1] = auth.uid()::text);
create policy "media_delete_own" on storage.objects for delete to authenticated
  using (bucket_id in ('audio','covers','avatars') and (storage.foldername(name))[1] = auth.uid()::text);
