-- Ark Mode: accounts, sync and friends.
-- Paste this whole file into Supabase → SQL Editor → New query → Run. Safe to run again.

-- ---------- profiles: your name, friend code and what friends can see ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null default 'Player' check (char_length(name) between 1 and 40),
  friend_code text not null unique default upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6)),
  share boolean not null default true,          -- let friends see your stats
  stats jsonb not null default '{}'::jsonb,     -- level, streak, boss damage this week, etc.
  updated_at timestamptz not null default now()
);

-- ---------- user_state: your whole Ark Mode save, one row per person ----------
create table if not exists public.user_state (
  user_id uuid primary key references auth.users (id) on delete cascade,
  doc jsonb not null,
  rev bigint not null default 1,
  device text,
  updated_at timestamptz not null default now()
);

-- ---------- friendships ----------
create table if not exists public.friendships (
  id bigint generated always as identity primary key,
  requester uuid not null references auth.users (id) on delete cascade,
  addressee uuid not null references auth.users (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  unique (requester, addressee),
  check (requester <> addressee)
);

-- ---------- cheers: little pings between friends ----------
create table if not exists public.cheers (
  id bigint generated always as identity primary key,
  sender uuid not null default auth.uid() references auth.users (id) on delete cascade,
  receiver uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('cheer', 'nudge', 'gg')),
  seen boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists cheers_receiver on public.cheers (receiver, seen);

-- ---------- helpers ----------
create or replace function public.are_friends(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from friendships
    where status = 'accepted'
      and ((requester = a and addressee = b) or (requester = b and addressee = a))
  );
$$;

-- New account → profile, named from Google or the sign-up form.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, name)
  values (
    new.id,
    left(coalesce(nullif(new.raw_user_meta_data ->> 'name', ''), nullif(new.raw_user_meta_data ->> 'full_name', ''), split_part(new.email, '@', 1), 'Player'), 40)
  )
  on conflict (id) do nothing;
  return new;
end;
$$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Save with a revision check, so two devices can't silently overwrite each other.
-- Returns the new revision, or null if someone else saved first (the app then merges and retries).
create or replace function public.push_state(p_doc jsonb, p_base_rev bigint, p_device text) returns bigint
language plpgsql security invoker set search_path = public as $$
declare r bigint;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if p_base_rev = 0 then
    insert into user_state (user_id, doc, rev, device) values (auth.uid(), p_doc, 1, p_device)
    on conflict (user_id) do nothing
    returning rev into r;
  else
    update user_state set doc = p_doc, rev = rev + 1, device = p_device, updated_at = now()
    where user_id = auth.uid() and rev = p_base_rev
    returning rev into r;
  end if;
  return r;
end;
$$;

-- Add a friend by their 6-letter code. If they already asked you, this accepts.
create or replace function public.request_friend(code text) returns text
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); them uuid;
begin
  if me is null then raise exception 'not signed in'; end if;
  select id into them from profiles where friend_code = upper(trim(code));
  if them is null then return 'not_found'; end if;
  if them = me then return 'self'; end if;
  if exists (select 1 from friendships where requester = them and addressee = me and status = 'pending') then
    update friendships set status = 'accepted' where requester = them and addressee = me;
    return 'accepted';
  end if;
  if exists (select 1 from friendships where (requester = me and addressee = them) or (requester = them and addressee = me)) then
    return 'exists';
  end if;
  insert into friendships (requester, addressee) values (me, them);
  return 'sent';
end;
$$;

-- Your friends and requests. Stats only for accepted friends who share them.
create or replace function public.friends_overview()
returns table (fid bigint, user_id uuid, name text, status text, incoming boolean, stats jsonb, updated_at timestamptz)
language sql stable security definer set search_path = public as $$
  select f.id, p.id, p.name, f.status, f.addressee = auth.uid(),
         case when f.status = 'accepted' and p.share then p.stats else null end,
         p.updated_at
  from friendships f
  join profiles p on p.id = case when f.requester = auth.uid() then f.addressee else f.requester end
  where auth.uid() in (f.requester, f.addressee);
$$;

-- ---------- row level security: everyone only ever touches their own rows ----------
alter table public.profiles enable row level security;
alter table public.user_state enable row level security;
alter table public.friendships enable row level security;
alter table public.cheers enable row level security;

drop policy if exists "own profile" on public.profiles;
create policy "own profile" on public.profiles for all
  using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "own save" on public.user_state;
create policy "own save" on public.user_state for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "see my friendships" on public.friendships;
create policy "see my friendships" on public.friendships for select
  using (auth.uid() in (requester, addressee));
drop policy if exists "accept requests to me" on public.friendships;
create policy "accept requests to me" on public.friendships for update
  using (addressee = auth.uid()) with check (addressee = auth.uid() and status = 'accepted');
drop policy if exists "remove my friendships" on public.friendships;
create policy "remove my friendships" on public.friendships for delete
  using (auth.uid() in (requester, addressee));

drop policy if exists "my cheers" on public.cheers;
create policy "my cheers" on public.cheers for select
  using (auth.uid() in (sender, receiver));
drop policy if exists "cheer friends" on public.cheers;
create policy "cheer friends" on public.cheers for insert
  with check (sender = auth.uid() and public.are_friends(sender, receiver));
drop policy if exists "mark my cheers seen" on public.cheers;
create policy "mark my cheers seen" on public.cheers for update
  using (receiver = auth.uid()) with check (receiver = auth.uid());

revoke all on function public.push_state(jsonb, bigint, text) from anon;
revoke all on function public.request_friend(text) from anon;
revoke all on function public.friends_overview() from anon;
revoke all on function public.are_friends(uuid, uuid) from anon;

-- ---------- live updates: your other devices and friends' cheers arrive instantly ----------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.user_state; exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.cheers; exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.friendships; exception when duplicate_object then null; end;
  end if;
end $$;
