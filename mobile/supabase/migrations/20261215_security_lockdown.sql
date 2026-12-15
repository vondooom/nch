-- ============================================================================
-- APPLIED to Local Hunts (NorCalHunt) project buphicdjkmmswuifmkyo (2026-12-15),
-- owner-approved security lockdown. Any further change needs Chris OK.
-- Pre-change snapshot (functions, policies, grants, RLS flags) for rollback was
-- taken from the live catalog before this ran.
--
-- Apply order: ... 20261209_trips.sql, 20261214_people_search.sql, this file.
-- Idempotent and transaction-safe: safe to run more than once.
-- ============================================================================
-- What this fixes
--
--  1. nch_search_hunters(q, lim) returned SETOF nch_profiles (every column:
--     user_types, logbook_privacy, updated_at). It now has exactly the shape
--     of nch_people_search: user_id, handle, display_name, home_area, caller
--     excluded, wildcards escaped, lim clamped to 1..20, signed-in only.
--     It is a thin wrapper so the two can't drift.
--
--  2. nch_trip_members: the "members RSVP for themselves" UPDATE policy only
--     pinned user_id, so a member could UPDATE their own row's trip_id to any
--     other trip's id and become a member of it (reading its meet point,
--     pins, checklist, updates, invite code), or rewrite role / via.
--     A guard trigger now freezes trip_id, user_id, role, via, joined_at for
--     client (anon/authenticated) updates. The app only updates rsvp.
--
--  3. nch_follows: the followee's UPDATE policy didn't pin follower_id, so a
--     followee could rewrite someone else's request into a forged "X follows
--     me" row. follower_id / followee_id / created_at are now frozen.
--
--  4. nch_group_invites: managers' UPDATE (meant for revoking) could rewrite
--     role / created_by / max_uses / uses / expires_at — e.g. a manager could
--     turn an owner-minted invite into an 'admin' invite and redeem it.
--     Client updates may now only set revoked_at.
--
--  5. hunt_group_members: managers could INSERT/UPDATE/DELETE any non-owner
--     role directly, bypassing the invite hierarchy (a 'manager' could make
--     themselves or anyone 'admin', or remove an admin). The policies now use
--     the same rule as invites: nch_inviter_may_grant(my role, group type,
--     role). Members can still leave. (The app never writes this table
--     directly; joins go through nch_redeem_invite / join_group_by_code.)
--
--  6. nch_trip_pins: trip_id / added_by are frozen on update (an adder could
--     re-attribute a pin or move it to another trip).
--     blinds: owner_id is frozen on client updates (a group blind editor could
--     re-own a group blind).
--
--  7. guest_days / club_draws / group_assignments INSERT now require
--     created_by = auth.uid() (it defaults to auth.uid(), but a client could
--     forge it, and guest_days uses it for delete rights).
--
--  8. Defense in depth for the anon role: every policy is TO authenticated and
--     every app call is session-gated, so anon already saw nothing. anon now
--     also has no table / sequence / function privileges in public, and new
--     objects created by postgres in public don't grant anon (or PUBLIC
--     EXECUTE) by default.
--
-- Deliberately left as is (see lockdown report):
--   * nch_profiles readable by every signed-in user (USING true). The app shows
--     handle, display name, home area and hunter types on profile cards;
--     logbook_privacy is also readable — low sensitivity, and hiding it with
--     column grants would break the shipped builds' own-profile read.
--   * hunt_groups.invite_code readable by every member of the group (it's the
--     shareable group code by design; join_group_by_code gives the lowest role).
--   * nch_follow_counts(target) for any hunter (public counts by design).
-- ============================================================================

begin;

-- ── 1. nch_search_hunters: public columns only ─────────────────────────────
drop function if exists public.nch_search_hunters(text, integer);
create function public.nch_search_hunters(q text, lim integer default 20)
returns table (user_id uuid, handle text, display_name text, home_area text)
language sql stable security invoker set search_path = '' as $$
  select s.user_id, s.handle, s.display_name, s.home_area
  from public.nch_people_search(q, lim) s;
$$;
comment on function public.nch_search_hunters(text, integer) is
  'Deprecated alias of nch_people_search (public columns only). Kept for old app builds.';
revoke all on function public.nch_search_hunters(text, integer) from public, anon;
grant execute on function public.nch_search_hunters(text, integer) to authenticated;

-- ── 2–6. immutable-column guards for client updates ────────────────────────
-- current_user is anon/authenticated for PostgREST calls and the function
-- owner inside SECURITY DEFINER functions, so server-side RPCs are unaffected.

create or replace function public.nch_trip_member_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('anon', 'authenticated')
     and (new.trip_id, new.user_id, new.role, new.via, new.joined_at)
         is distinct from (old.trip_id, old.user_id, old.role, old.via, old.joined_at) then
    raise exception 'only your RSVP can change' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists nch_trip_members_guard on public.nch_trip_members;
create trigger nch_trip_members_guard before update on public.nch_trip_members
  for each row execute function public.nch_trip_member_guard();

create or replace function public.nch_follow_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('anon', 'authenticated')
     and (new.follower_id, new.followee_id, new.created_at)
         is distinct from (old.follower_id, old.followee_id, old.created_at) then
    raise exception 'only the status of a follow can change' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists nch_follows_guard on public.nch_follows;
create trigger nch_follows_guard before update on public.nch_follows
  for each row execute function public.nch_follow_guard();

create or replace function public.nch_group_invite_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('anon', 'authenticated')
     and (new.id, new.group_id, new.code, new.role, new.created_by, new.created_at,
          new.expires_at, new.max_uses, new.uses)
         is distinct from (old.id, old.group_id, old.code, old.role, old.created_by, old.created_at,
          old.expires_at, old.max_uses, old.uses) then
    raise exception 'an invite can only be revoked' using errcode = '42501';
  end if;
  if current_user in ('anon', 'authenticated')
     and old.revoked_at is not null and new.revoked_at is distinct from old.revoked_at then
    raise exception 'a revoked invite stays revoked' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists nch_group_invites_guard on public.nch_group_invites;
create trigger nch_group_invites_guard before update on public.nch_group_invites
  for each row execute function public.nch_group_invite_guard();

create or replace function public.nch_trip_pin_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('anon', 'authenticated')
     and (new.trip_id, new.added_by) is distinct from (old.trip_id, old.added_by) then
    raise exception 'that can''t change' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists nch_trip_pins_guard on public.nch_trip_pins;
create trigger nch_trip_pins_guard before update on public.nch_trip_pins
  for each row execute function public.nch_trip_pin_guard();

create or replace function public.nch_blind_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('anon', 'authenticated') and new.owner_id is distinct from old.owner_id then
    raise exception 'a blind''s owner can''t change' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists blinds_guard on public.blinds;
create trigger blinds_guard before update on public.blinds
  for each row execute function public.nch_blind_guard();

-- Trigger functions need no EXECUTE grant.
revoke all on function public.nch_trip_member_guard()  from public, anon, authenticated;
revoke all on function public.nch_follow_guard()       from public, anon, authenticated;
revoke all on function public.nch_group_invite_guard() from public, anon, authenticated;
revoke all on function public.nch_trip_pin_guard()     from public, anon, authenticated;
revoke all on function public.nch_blind_guard()        from public, anon, authenticated;

-- ── 5. hunt_group_members follows the invite hierarchy ─────────────────────
drop policy if exists "managers add members" on public.hunt_group_members;
create policy "managers add members" on public.hunt_group_members
  for insert to authenticated
  with check (
    public.nch_can_manage_group(group_id)
    and public.nch_inviter_may_grant(public.nch_group_role(group_id), public.nch_group_type(group_id), role)
  );

drop policy if exists "managers change roles" on public.hunt_group_members;
create policy "managers change roles" on public.hunt_group_members
  for update to authenticated
  using (
    public.nch_can_manage_group(group_id)
    and user_id <> (select auth.uid())
    and public.nch_inviter_may_grant(public.nch_group_role(group_id), public.nch_group_type(group_id), role)
  )
  with check (
    public.nch_can_manage_group(group_id)
    and user_id <> (select auth.uid())
    and public.nch_inviter_may_grant(public.nch_group_role(group_id), public.nch_group_type(group_id), role)
  );

drop policy if exists "managers remove members, members leave" on public.hunt_group_members;
create policy "managers remove members, members leave" on public.hunt_group_members
  for delete to authenticated
  using (
    role <> 'owner'
    and (
      user_id = (select auth.uid())
      or (
        public.nch_can_manage_group(group_id)
        and public.nch_inviter_may_grant(public.nch_group_role(group_id), public.nch_group_type(group_id), role)
      )
    )
  );

-- ── 7. created_by can't be forged ───────────────────────────────────────────
drop policy if exists "managers or the host log guest days" on public.guest_days;
create policy "managers or the host log guest days" on public.guest_days
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and (
      public.nch_can_manage_group(group_id)
      or (
        public.nch_has_role(group_id, array['member'])
        and exists (
          select 1 from public.hunt_group_roster r
          where r.id = guest_days.host_roster_id and r.group_id = guest_days.group_id
            and r.user_id = (select auth.uid())
        )
      )
    )
  );

drop policy if exists "managers run draws" on public.club_draws;
create policy "managers run draws" on public.club_draws
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and public.nch_can_manage_group(group_id)
    and public.nch_group_type(group_id) = 'duck_club'
  );

drop policy if exists "slate builders add lines" on public.group_assignments;
create policy "slate builders add lines" on public.group_assignments
  for insert to authenticated
  with check (created_by = (select auth.uid()) and public.nch_can_assign(group_id));

-- ── 8. anon gets nothing in public ─────────────────────────────────────────
revoke all on all tables    in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke all on all functions in schema public from anon, public;
-- Re-grant what signed-in users need (revoking PUBLIC above doesn't touch the
-- explicit authenticated grants, but be explicit for the RPCs the app calls and
-- the helpers RLS policies call).
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prorettype <> 'trigger'::regtype
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $$;

alter default privileges for role postgres in schema public revoke all on tables    from anon;
alter default privileges for role postgres in schema public revoke all on sequences from anon;
alter default privileges for role postgres in schema public revoke all on functions from anon, public;

commit;
