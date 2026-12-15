-- ============================================================================
-- Local Hunts — App Store / Google Play readiness (Build 10), 2026-12-15.
-- Project buphicdjkmmswuifmkyo. Apply AFTER 20261215_security_lockdown.sql.
-- Idempotent: safe to run more than once.
-- Pre-change definitions of the two functions replaced below are in
-- /workspace/nch/lockdown-before.sql ("-- before app store readiness").
-- ============================================================================
-- What this adds
--
--  1. Account deletion (Apple 5.1.1(v), Google Play): nch_delete_my_account()
--     deletes the CALLER's profile and auth.users row. Every FK to auth.users
--     is ON DELETE CASCADE or SET NULL, so hunt logs, follows, trips the caller
--     organized (with their members/items/pins/updates/invites), groups they
--     own, group memberships, blinds and invites go with it. Reports the caller
--     filed stay (reporter_id -> null) so moderation history survives.
--
--  2. Block (guideline 1.2): nch_blocks(blocker_id, blocked_id). Users see and
--     manage only their own rows. nch_block_user(target) blocks and removes
--     follows both ways. A blocked pair can't send follow requests (trigger),
--     doesn't find each other in people search, and doesn't see each other's
--     entries (feed and profile log via nch_visible_hunts).
--
--  3. Report (guideline 1.2): nch_reports. Insert-only for the reporter; no
--     client can read reports. Review them in the Supabase dashboard.
--
-- The App Review demo account (review@localhunts.app) was created directly in
-- the live project, NOT here: its password must never be in the repo. The
-- credentials are in /home/box/.secrets/localhunts_review_account.
-- ============================================================================

-- ── blocks ──────────────────────────────────────────────────────────────────

create table if not exists public.nch_blocks (
  blocker_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  blocked_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint nch_blocks_not_self check (blocker_id <> blocked_id)
);
create index if not exists nch_blocks_blocked_idx on public.nch_blocks (blocked_id);

alter table public.nch_blocks enable row level security;
revoke all on table public.nch_blocks from public, anon, authenticated;
grant select, insert, delete on table public.nch_blocks to authenticated;

drop policy if exists "users read their own blocks" on public.nch_blocks;
create policy "users read their own blocks" on public.nch_blocks
  for select to authenticated using (blocker_id = (select auth.uid()));
drop policy if exists "users block as themselves" on public.nch_blocks;
create policy "users block as themselves" on public.nch_blocks
  for insert to authenticated with check (blocker_id = (select auth.uid()));
drop policy if exists "users unblock their own blocks" on public.nch_blocks;
create policy "users unblock their own blocks" on public.nch_blocks
  for delete to authenticated using (blocker_id = (select auth.uid()));

-- Either direction between the caller and `other`. Definer so the invoker-rights
-- search function can see "they blocked me" rows, which RLS hides.
create or replace function public.nch_is_blocked_with(other uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.nch_blocks b
    where (b.blocker_id = (select auth.uid()) and b.blocked_id = other)
       or (b.blocker_id = other and b.blocked_id = (select auth.uid()))
  );
$$;
revoke all on function public.nch_is_blocked_with(uuid) from public, anon;
grant execute on function public.nch_is_blocked_with(uuid) to authenticated;

-- Block + drop follows both ways, in one call.
create or replace function public.nch_block_user(target uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if target is null or target = uid then
    raise exception 'can''t block that account' using errcode = '22023';
  end if;
  insert into public.nch_blocks (blocker_id, blocked_id) values (uid, target)
  on conflict do nothing;
  delete from public.nch_follows
  where (follower_id = uid and followee_id = target)
     or (follower_id = target and followee_id = uid);
end;
$$;
revoke all on function public.nch_block_user(uuid) from public, anon;
grant execute on function public.nch_block_user(uuid) to authenticated;

-- No follow requests across a block, either direction.
create or replace function public.nch_follow_block_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.nch_blocks b
    where (b.blocker_id = new.follower_id and b.blocked_id = new.followee_id)
       or (b.blocker_id = new.followee_id and b.blocked_id = new.follower_id)
  ) then
    raise exception 'you can''t follow this hunter' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.nch_follow_block_guard() from public, anon, authenticated;
drop trigger if exists nch_follows_block_guard on public.nch_follows;
create trigger nch_follows_block_guard before insert on public.nch_follows
  for each row execute function public.nch_follow_block_guard();

-- ── reports ─────────────────────────────────────────────────────────────────

create table if not exists public.nch_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid default auth.uid() references auth.users (id) on delete set null,
  target_type text not null check (target_type in ('profile', 'hunt', 'trip', 'other')),
  target_id text not null check (char_length(target_id) between 1 and 200),
  reason text not null check (reason in ('spam', 'harassment', 'inappropriate', 'other')),
  details text check (details is null or char_length(details) <= 1000),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);
create index if not exists nch_reports_created_idx on public.nch_reports (created_at desc);

alter table public.nch_reports enable row level security;
revoke all on table public.nch_reports from public, anon, authenticated;
grant insert (reporter_id, target_type, target_id, reason, details) on table public.nch_reports to authenticated;

drop policy if exists "users file reports as themselves" on public.nch_reports;
create policy "users file reports as themselves" on public.nch_reports
  for insert to authenticated with check (reporter_id = (select auth.uid()));
-- No select / update / delete policy: reports are write-only from the app.

-- ── account deletion ────────────────────────────────────────────────────────

create or replace function public.nch_delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  -- Explicit for the tables keyed on the profile; the rest cascades from auth.users.
  delete from public.nch_blocks where blocker_id = uid or blocked_id = uid;
  delete from public.nch_follows where follower_id = uid or followee_id = uid;
  delete from public.hunt_logs where user_id = uid;
  delete from public.nch_profiles where user_id = uid;
  delete from auth.users where id = uid;
end;
$$;
revoke all on function public.nch_delete_my_account() from public, anon;
grant execute on function public.nch_delete_my_account() to authenticated;

-- ── hide blocked users: people search ───────────────────────────────────────
-- Same as 20261214 + one line (not blocked either way).

create or replace function public.nch_people_search(q text, lim integer default 20)
returns table(user_id uuid, handle text, display_name text, home_area text)
language sql
stable
set search_path = ''
as $function$
  with me as (
    select (select auth.uid()) as uid
  ), t as (
    select left(lower(btrim(regexp_replace(coalesce(q, ''), '^@+', ''))), 40) as s
  ), e as (
    select s, replace(replace(replace(s, '\', '\\'), '%', '\%'), '_', '\_') as esc from t
  )
  select p.user_id, p.handle, p.display_name, p.home_area
  from public.nch_profiles p, e, me
  where me.uid is not null
    and p.user_id <> me.uid
    and char_length(e.s) >= 2
    and (p.handle is not null or nullif(btrim(p.display_name), '') is not null)
    and (
      lower(p.handle) like '%' || e.esc || '%' escape '\'
      or lower(p.display_name) like '%' || e.esc || '%' escape '\'
    )
    and not public.nch_is_blocked_with(p.user_id)
  order by
    coalesce(lower(p.handle) = e.s, false) desc,
    coalesce(lower(p.handle) like e.esc || '%' escape '\', false) desc,
    coalesce(lower(p.display_name) like e.esc || '%' escape '\', false) desc,
    lower(coalesce(nullif(btrim(p.display_name), ''), p.handle)) asc,
    p.user_id
  limit least(greatest(coalesce(lim, 20), 1), 20);
$function$;
revoke all on function public.nch_people_search(text, integer) from public, anon;
grant execute on function public.nch_people_search(text, integer) to authenticated;

-- ── hide blocked users: feed + another hunter's log ─────────────────────────
-- Same as 20261113/20261215 + one line (not blocked either way).

create or replace function public.nch_visible_hunts(author uuid default null::uuid, lim integer default 50)
returns table(author_id uuid, handle text, display_name text, home_area text, user_types text[], hunt_id text, hunt_date date, visibility text, group_ids uuid[], payload jsonb, is_friend boolean, viewer_groups jsonb)
language sql
stable security definer
set search_path = ''
as $function$
  with me as (select (select auth.uid()) as uid),
  picked as (
    select h.*
    from public.hunt_logs h, me
    where me.uid is not null
      and h.user_id is not null
      and h.user_id <> me.uid
      and h.visibility <> 'only_me'
      and (
        (nch_visible_hunts.author is not null and h.user_id = nch_visible_hunts.author)
        or (
          nch_visible_hunts.author is null
          and exists (
            select 1 from public.nch_follows f
            where f.follower_id = me.uid and f.followee_id = h.user_id and f.status = 'accepted'
          )
        )
      )
      and not exists (
        select 1 from public.nch_blocks b
        where (b.blocker_id = me.uid and b.blocked_id = h.user_id)
           or (b.blocker_id = h.user_id and b.blocked_id = me.uid)
      )
      and public.nch_can_see_hunt(h.id)
    order by h.hunt_date desc, h.created_at desc
    limit least(greatest(coalesce(nch_visible_hunts.lim, 50), 1), 200)
  )
  select
    h.user_id,
    p.handle,
    p.display_name,
    p.home_area,
    p.user_types,
    h.id,
    h.hunt_date,
    h.visibility,
    array(
      select hg.gid from (
        select h.group_id as gid where h.group_id is not null
        union
        select gh.group_id from public.hunt_group_hunts gh where gh.hunt_id = h.id
      ) hg
      where exists (select 1 from public.hunt_group_members m where m.group_id = hg.gid and m.user_id = (select uid from me))
    ),
    case when public.nch_sees_hunt_detail(h.id) then h.payload - 'photo' else public.nch_redact_hunt_payload(h.payload) end,
    public.nch_is_friend(h.user_id),
    coalesce((
      select jsonb_agg(jsonb_build_object(
        'group_id', m.group_id,
        'group_type', g.group_type,
        'viewer_role', m.role,
        'with_author', exists (select 1 from public.hunt_group_members a where a.group_id = m.group_id and a.user_id = h.user_id)
      ))
      from public.hunt_group_members m
      join public.hunt_groups g on g.id = m.group_id
      where m.user_id = (select uid from me)
        and (
          exists (select 1 from public.hunt_group_members a where a.group_id = m.group_id and a.user_id = h.user_id)
          or m.group_id = h.group_id
          or exists (select 1 from public.hunt_group_hunts gh where gh.group_id = m.group_id and gh.hunt_id = h.id)
        )
    ), '[]'::jsonb)
  from picked h
  left join public.nch_profiles p on p.user_id = h.user_id
  order by h.hunt_date desc, h.created_at desc;
$function$;
revoke all on function public.nch_visible_hunts(uuid, integer) from public, anon;
grant execute on function public.nch_visible_hunts(uuid, integer) to authenticated;
