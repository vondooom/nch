-- ============================================================================
-- NOT APPLIED. DO NOT APPLY without Chris OK.
-- Do not `supabase db push`, psql, or paste this into any project's SQL editor.
--
-- Apply order on the NorCalHunt project:
--   supabase/schema.sql
--   migrations/20261106_hunt_logs_auth.sql
--   migrations/20261111_guide_groups.sql
--   migrations/20261112_user_types_blinds_assignments.sql
--   migrations/20261113_social.sql
--   migrations/20261209_trips.sql                          ← this file
-- ============================================================================
-- NorCalHunt Build 8 · hunt / fish / camp logging (+ trips, added later in
-- this file by the Trips work).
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
