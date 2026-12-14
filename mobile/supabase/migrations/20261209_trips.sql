-- ============================================================================
-- APPLIED to NorCalHunt project buphicdjkmmswuifmkyo (2026-12-09). Any further change needs Chris OK.
-- Never apply this to any other project.
-- Do not re-run it (`supabase db push`, psql, SQL editor) without Chris OK.
--
-- Apply order on the NorCalHunt project:
--   supabase/schema.sql
--   migrations/20261106_hunt_logs_auth.sql
--   migrations/20261111_guide_groups.sql
--   migrations/20261112_user_types_blinds_assignments.sql
--   migrations/20261113_social.sql
--   migrations/20261209_trips.sql                          ← this file
-- ============================================================================
-- NorCalHunt Build 8 · hunt / fish / camp logging (section 1) and TRIPS
-- (section 2, its own begin / commit further down).
--
-- 1. LOG ACTIVITY. The app now logs three kinds of entry into the same
--    hunt_logs table: hunts, fishing and camping. The app keeps everything in
--    `payload` (jsonb) — that's the source of truth and it already syncs today
--    with no schema change:
--      payload.activity    'hunt' | 'fish' | 'camp' (missing = 'hunt')
--      payload.fish        [{ id, species, count, lengthIn?, weightLb? }]
--      payload.fishMethod  'bait' | 'lure' | 'fly' | 'trolling' | 'other'
--      payload.nights      integer (camp)
--      payload.county      coarse county for fish / camp ("Plumas")
--    Camp SITE names ride in payload.blind and the lake / campground in
--    payload.locationName, both already stripped for friends / public by
--    nch_redact_hunt_payload() (20261113). So the privacy rule — outsiders see
--    a coarse area only, never GPS, blind, site or notes — holds for fish and
--    camp on the live DB before this file is applied, and after.
--
--    This section only adds a read-only `activity` column, GENERATED from the
--    payload, so RLS / views / aggregates can filter by it without the app
--    sending anything new (the app never writes it; inserts that omit it are
--    unaffected). hunt_logs already has RLS enabled (20261106) and every
--    existing policy stays as is.
--
-- Nothing here drops or weakens a protection from earlier migrations.

begin;

-- ── 1. hunt_logs.activity ────────────────────────────────────────────────

alter table public.hunt_logs
  add column if not exists activity text
    generated always as (
      case when payload ->> 'activity' in ('hunt', 'fish', 'camp') then payload ->> 'activity' else 'hunt' end
    ) stored;

-- Light shape checks on the new payload fields (all optional).
alter table public.hunt_logs drop constraint if exists hunt_logs_build8_activity_check;
alter table public.hunt_logs add constraint hunt_logs_build8_activity_check check (
  (payload -> 'fish' is null or jsonb_typeof(payload -> 'fish') = 'array')
  and (payload -> 'nights' is null or jsonb_typeof(payload -> 'nights') = 'number')
  and (payload ->> 'fishMethod' is null or payload ->> 'fishMethod' in ('bait', 'lure', 'fly', 'trolling', 'other'))
  and (payload ->> 'county' is null or char_length(payload ->> 'county') <= 40)
);

create index if not exists hunt_logs_user_activity_date on public.hunt_logs (user_id, activity, hunt_date desc);

-- RLS stays on (already enabled in 20261106; repeated so this file is safe alone).
alter table public.hunt_logs enable row level security;

commit;


-- ============================================================================
-- 2. TRIPS (APPLIED 2026-12-09). Plan a hunt / fish / camp trip with friends: who's
--    going, when and where to meet, who's bringing what, updates, and pins.
--
--    nch_trips          one row per trip (owner_id = the organizer)
--    nch_trip_members   who's on it + RSVP (going | maybe | no | pending)
--    nch_trip_items     "who's bringing what" checklist
--    nch_trip_updates   notes / updates feed
--    nch_trip_pins      meet point / pins / route waypoints
--    nch_trip_invites   link codes (norcalhunt://trip/XXXX-XXXX)
--
--    PRIVACY. Everything about a trip — meet-point coordinates, pins, notes,
--    updates, the checklist and the member list — is readable by trip MEMBERS
--    only (RLS through is_trip_member()). Someone holding an invite code who
--    hasn't joined gets peek_trip_invite(): name, type, start date and a head
--    count, nothing else. Joining goes through accept_trip_invite(), which
--    adds the caller (and only the caller) as a member, once.
--
--    WHO DOES WHAT
--    - Organizer: edits / deletes the trip, mints / revokes invite codes,
--      adds friends or group-mates (only people they're friends with or share
--      a group with — nch_is_friend / nch_shares_group_with from 20261113),
--      removes members, unclaims anything.
--    - Members: RSVP for themselves, add items / updates / pins, claim an
--      unclaimed item for themselves, drop their own claim, check items off,
--      remove what they added, leave.
--    - Claim rules (trigger nch_trip_item_guard): one claimer at a time; you
--      can't take someone else's claim; only the claimer or the organizer can
--      clear it; only the adder or organizer can rename an item.
--
--    Needs 20261113_social.sql first (nch_touch_updated_at, nch_is_friend,
--    nch_shares_group_with, nch_profiles.handle).
-- ============================================================================

begin;

-- ── tables ───────────────────────────────────────────────────────────────

create table if not exists public.nch_trips (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(btrim(name)) between 1 and 60),
  trip_type   text not null check (trip_type in ('hunt', 'fish', 'camp', 'mixed')),
  start_at    timestamptz not null,
  end_at      timestamptz,
  meet_label  text not null default '' check (char_length(meet_label) <= 120),
  meet_lat    double precision check (meet_lat between -90 and 90),
  meet_lng    double precision check (meet_lng between -180 and 180),
  notes       text not null default '' check (char_length(notes) <= 2000),
  owner_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check (end_at is null or end_at >= start_at),
  check ((meet_lat is null) = (meet_lng is null))
);
create index if not exists nch_trips_owner on public.nch_trips (owner_id, start_at desc);

create table if not exists public.nch_trip_members (
  trip_id      uuid not null references public.nch_trips (id) on delete cascade,
  user_id      uuid not null references auth.users (id) on delete cascade,
  role         text not null default 'member' check (role in ('owner', 'member')),
  rsvp         text not null default 'pending' check (rsvp in ('going', 'maybe', 'no', 'pending')),
  via          text not null default 'link' check (via in ('created', 'friend', 'group', 'link')),
  display_name text not null default '' check (char_length(display_name) <= 40),
  handle       text check (handle is null or char_length(handle) <= 20),
  joined_at    timestamptz not null default now(),
  primary key (trip_id, user_id)
);
create index if not exists nch_trip_members_user on public.nch_trip_members (user_id);
-- Exactly one organizer row per trip.
create unique index if not exists nch_trip_members_one_owner on public.nch_trip_members (trip_id) where role = 'owner';

create table if not exists public.nch_trip_items (
  id          uuid primary key default gen_random_uuid(),
  trip_id     uuid not null references public.nch_trips (id) on delete cascade,
  label       text not null check (char_length(btrim(label)) between 1 and 60),
  added_by    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  claimed_by  uuid references auth.users (id) on delete set null,
  done        boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists nch_trip_items_trip on public.nch_trip_items (trip_id, created_at);

create table if not exists public.nch_trip_updates (
  id          uuid primary key default gen_random_uuid(),
  trip_id     uuid not null references public.nch_trips (id) on delete cascade,
  author      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  body        text not null check (char_length(btrim(body)) between 1 and 500),
  created_at  timestamptz not null default now()
);
create index if not exists nch_trip_updates_trip on public.nch_trip_updates (trip_id, created_at desc);

create table if not exists public.nch_trip_pins (
  id          uuid primary key default gen_random_uuid(),
  trip_id     uuid not null references public.nch_trips (id) on delete cascade,
  label       text not null check (char_length(btrim(label)) between 1 and 60),
  lat         double precision not null check (lat between -90 and 90),
  lng         double precision not null check (lng between -180 and 180),
  kind        text not null default 'pin' check (kind in ('meet', 'pin', 'waypoint')),
  added_by    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now()
);
create index if not exists nch_trip_pins_trip on public.nch_trip_pins (trip_id, sort_order);

-- The app picks the code (same no-0/O/1/I alphabet as group codes, 8 chars ≈
-- 40 bits); the primary key rejects a clash and the app rolls again.
create table if not exists public.nch_trip_invites (
  code        text primary key check (code ~ '^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$'),
  trip_id     uuid not null references public.nch_trips (id) on delete cascade,
  created_by  uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now(),
  revoked_at  timestamptz
);
-- One live code per trip; revoke it to mint a new one.
create unique index if not exists nch_trip_invites_one_live on public.nch_trip_invites (trip_id) where revoked_at is null;

alter table public.nch_trips enable row level security;
alter table public.nch_trip_members enable row level security;
alter table public.nch_trip_items enable row level security;
alter table public.nch_trip_updates enable row level security;
alter table public.nch_trip_pins enable row level security;
alter table public.nch_trip_invites enable row level security;

-- ── helpers ──────────────────────────────────────────────────────────────
-- security definer so policies on nch_trip_members can call them without
-- recursing into their own RLS.

create or replace function public.is_trip_member(tid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.nch_trip_members m
    where m.trip_id = tid and m.user_id = (select auth.uid())
  );
$$;

create or replace function public.is_trip_owner(tid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.nch_trips t
    where t.id = tid and t.owner_id = (select auth.uid())
  );
$$;

-- The organizer is a member from the moment the trip exists.
create or replace function public.nch_trip_add_owner()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_name   text;
  v_handle text;
begin
  select left(coalesce(nullif(btrim(p.display_name), ''), p.handle, ''), 40), p.handle
    into v_name, v_handle
    from public.nch_profiles p where p.user_id = new.owner_id;
  insert into public.nch_trip_members (trip_id, user_id, role, rsvp, via, display_name, handle)
  values (new.id, new.owner_id, 'owner', 'going', 'created', coalesce(v_name, ''), v_handle)
  on conflict (trip_id, user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists nch_trips_add_owner on public.nch_trips;
create trigger nch_trips_add_owner after insert on public.nch_trips
  for each row execute function public.nch_trip_add_owner();

drop trigger if exists nch_trips_touch on public.nch_trips;
create trigger nch_trips_touch before update on public.nch_trips
  for each row execute function public.nch_touch_updated_at();

-- Claim rules. Runs for every UPDATE on nch_trip_items (RLS has already
-- checked the caller is a member). Service-role / SQL-editor updates
-- (auth.uid() null) pass through.
create or replace function public.nch_trip_item_guard()
returns trigger language plpgsql set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    return new;
  end if;
  if new.trip_id is distinct from old.trip_id or new.added_by is distinct from old.added_by then
    raise exception 'that can''t change' using errcode = '42501';
  end if;
  if new.label is distinct from old.label
     and old.added_by <> uid and not public.is_trip_owner(old.trip_id) then
    raise exception 'only whoever added it or the organizer can rename it' using errcode = '42501';
  end if;
  if new.claimed_by is distinct from old.claimed_by then
    if new.claimed_by is not null then
      -- Claiming: only for yourself, and only if nobody has it.
      if new.claimed_by <> uid then
        raise exception 'you can only claim an item for yourself' using errcode = '42501';
      end if;
      if old.claimed_by is not null then
        raise exception 'someone is already bringing that' using errcode = '42501';
      end if;
    else
      -- Unclaiming: the claimer or the organizer.
      if old.claimed_by <> uid and not public.is_trip_owner(old.trip_id) then
        raise exception 'only the claimer or the organizer can change that' using errcode = '42501';
      end if;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists nch_trip_items_guard on public.nch_trip_items;
create trigger nch_trip_items_guard before update on public.nch_trip_items
  for each row execute function public.nch_trip_item_guard();

-- ── policies ─────────────────────────────────────────────────────────────

-- nch_trips
create policy "trip members read the trip"
  on public.nch_trips for select to authenticated
  using (owner_id = (select auth.uid()) or public.is_trip_member(id));
create policy "hunters create trips as themselves"
  on public.nch_trips for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy "organizer edits the trip"
  on public.nch_trips for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
create policy "organizer deletes the trip"
  on public.nch_trips for delete to authenticated
  using (owner_id = (select auth.uid()));

-- nch_trip_members
create policy "trip members see who's on the trip"
  on public.nch_trip_members for select to authenticated
  using (public.is_trip_member(trip_id));
-- The organizer adds people they know (friends / group-mates) as invited.
-- Link joins go through accept_trip_invite(); the organizer row comes from
-- the nch_trips_add_owner trigger.
create policy "organizer adds friends and group-mates"
  on public.nch_trip_members for insert to authenticated
  with check (
    public.is_trip_owner(trip_id)
    and user_id <> (select auth.uid())
    and role = 'member'
    and rsvp = 'pending'
    and via in ('friend', 'group')
    and (public.nch_is_friend(user_id) or public.nch_shares_group_with(user_id))
  );
-- Column grant below limits this to rsvp.
create policy "members RSVP for themselves"
  on public.nch_trip_members for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and rsvp in ('going', 'maybe', 'no'));
create policy "members leave; organizer removes"
  on public.nch_trip_members for delete to authenticated
  using (role <> 'owner' and (user_id = (select auth.uid()) or public.is_trip_owner(trip_id)));

-- nch_trip_items
create policy "trip members read the checklist"
  on public.nch_trip_items for select to authenticated
  using (public.is_trip_member(trip_id));
create policy "trip members add items"
  on public.nch_trip_items for insert to authenticated
  with check (
    public.is_trip_member(trip_id)
    and added_by = (select auth.uid())
    and (claimed_by is null or claimed_by = (select auth.uid()))
  );
-- Claim / unclaim / check off. Claim rules live in nch_trip_item_guard.
create policy "trip members claim and check off items"
  on public.nch_trip_items for update to authenticated
  using (public.is_trip_member(trip_id))
  with check (public.is_trip_member(trip_id));
create policy "adder or organizer removes an item"
  on public.nch_trip_items for delete to authenticated
  using (public.is_trip_member(trip_id) and (added_by = (select auth.uid()) or public.is_trip_owner(trip_id)));

-- nch_trip_updates
create policy "trip members read updates"
  on public.nch_trip_updates for select to authenticated
  using (public.is_trip_member(trip_id));
create policy "trip members post updates as themselves"
  on public.nch_trip_updates for insert to authenticated
  with check (public.is_trip_member(trip_id) and author = (select auth.uid()));
create policy "author or organizer removes an update"
  on public.nch_trip_updates for delete to authenticated
  using (public.is_trip_member(trip_id) and (author = (select auth.uid()) or public.is_trip_owner(trip_id)));

-- nch_trip_pins (members only — these are spots)
create policy "trip members read pins"
  on public.nch_trip_pins for select to authenticated
  using (public.is_trip_member(trip_id));
create policy "trip members drop pins as themselves"
  on public.nch_trip_pins for insert to authenticated
  with check (public.is_trip_member(trip_id) and added_by = (select auth.uid()));
create policy "adder or organizer edits a pin"
  on public.nch_trip_pins for update to authenticated
  using (public.is_trip_member(trip_id) and (added_by = (select auth.uid()) or public.is_trip_owner(trip_id)))
  with check (public.is_trip_member(trip_id));
create policy "adder or organizer removes a pin"
  on public.nch_trip_pins for delete to authenticated
  using (public.is_trip_member(trip_id) and (added_by = (select auth.uid()) or public.is_trip_owner(trip_id)));

-- nch_trip_invites (members can see the code to share it; organizer mints / revokes)
create policy "trip members see the invite code"
  on public.nch_trip_invites for select to authenticated
  using (public.is_trip_member(trip_id));
create policy "organizer mints invite codes"
  on public.nch_trip_invites for insert to authenticated
  with check (public.is_trip_owner(trip_id) and created_by = (select auth.uid()) and revoked_at is null);
create policy "organizer revokes invite codes"
  on public.nch_trip_invites for update to authenticated
  using (public.is_trip_owner(trip_id))
  with check (public.is_trip_owner(trip_id));

-- ── invite link RPCs ─────────────────────────────────────────────────────

-- What the join screen shows before you're on the trip: name, type, start
-- date, head count. Never the meet point, pins, notes, checklist or names.
create or replace function public.peek_trip_invite(p_code text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when (select auth.uid()) is null then null else (
    select jsonb_build_object(
      'name', t.name,
      'trip_type', t.trip_type,
      'start_at', t.start_at,
      'member_count', (select count(*) from public.nch_trip_members m where m.trip_id = t.id)
    )
    from public.nch_trip_invites i
    join public.nch_trips t on t.id = i.trip_id
    where i.code = upper(btrim(p_code)) and i.revoked_at is null
  ) end;
$$;

-- Join with a code. Adds the caller only, as a member with RSVP pending;
-- already on the trip = no change. Returns { trip_id, already_member }.
create or replace function public.accept_trip_invite(p_code text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  uid      uuid := (select auth.uid());
  inv      public.nch_trip_invites;
  v_name   text;
  v_handle text;
begin
  if uid is null then
    raise exception 'sign in to join a trip';
  end if;
  select * into inv from public.nch_trip_invites i
    where i.code = upper(btrim(p_code)) and i.revoked_at is null;
  if not found then
    raise exception 'no trip with that code';
  end if;
  if exists (select 1 from public.nch_trip_members m where m.trip_id = inv.trip_id and m.user_id = uid) then
    return jsonb_build_object('trip_id', inv.trip_id, 'already_member', true);
  end if;
  -- Serialize joins on this trip so the 50-person cap holds.
  perform 1 from public.nch_trips t where t.id = inv.trip_id for update;
  if (select count(*) from public.nch_trip_members m where m.trip_id = inv.trip_id) >= 50 then
    raise exception 'this trip is full';
  end if;
  select left(coalesce(nullif(btrim(p.display_name), ''), p.handle, ''), 40), p.handle
    into v_name, v_handle
    from public.nch_profiles p where p.user_id = uid;
  insert into public.nch_trip_members (trip_id, user_id, role, rsvp, via, display_name, handle)
  values (inv.trip_id, uid, 'member', 'pending', 'link', coalesce(v_name, ''), v_handle)
  on conflict (trip_id, user_id) do nothing;
  return jsonb_build_object('trip_id', inv.trip_id, 'already_member', false);
end;
$$;

-- ── grants ───────────────────────────────────────────────────────────────

revoke all on function public.is_trip_member(uuid) from public, anon;
revoke all on function public.is_trip_owner(uuid) from public, anon;
revoke all on function public.nch_trip_add_owner() from public, anon, authenticated;
revoke all on function public.nch_trip_item_guard() from public, anon, authenticated;
revoke all on function public.peek_trip_invite(text) from public, anon;
revoke all on function public.accept_trip_invite(text) from public, anon;

grant execute on function public.is_trip_member(uuid) to authenticated;
grant execute on function public.is_trip_owner(uuid) to authenticated;
grant execute on function public.peek_trip_invite(text) to authenticated;
grant execute on function public.accept_trip_invite(text) to authenticated;

revoke all on public.nch_trips, public.nch_trip_members, public.nch_trip_items,
  public.nch_trip_updates, public.nch_trip_pins, public.nch_trip_invites from anon;

grant select, insert, delete on public.nch_trips to authenticated;
grant update (name, trip_type, start_at, end_at, meet_label, meet_lat, meet_lng, notes) on public.nch_trips to authenticated;
grant select, insert, delete on public.nch_trip_members to authenticated;
grant update (rsvp) on public.nch_trip_members to authenticated;
grant select, insert, delete on public.nch_trip_items to authenticated;
grant update (label, claimed_by, done) on public.nch_trip_items to authenticated;
grant select, insert, delete on public.nch_trip_updates to authenticated;
grant select, insert, delete on public.nch_trip_pins to authenticated;
grant update (label, kind, sort_order) on public.nch_trip_pins to authenticated;
grant select, insert on public.nch_trip_invites to authenticated;
grant update (revoked_at) on public.nch_trip_invites to authenticated;

commit;
