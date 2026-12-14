-- ============================================================================
-- APPLIED to NorCalHunt project buphicdjkmmswuifmkyo (2026-12-14). Any further change needs Chris OK.
-- Do not re-run it (`supabase db push`, psql, SQL editor) without Chris OK.
-- For the dedicated NorCalHunt Supabase project ONLY.
--
-- Apply order on the NorCalHunt project:
--   supabase/schema.sql
--   migrations/20261106_hunt_logs_auth.sql
--   migrations/20261111_guide_groups.sql
--   migrations/20261112_user_types_blinds_assignments.sql
--   migrations/20261113_social.sql      (handle / home_area columns, profile RLS, nch_follows)
--   migrations/20261209_trips.sql
--   migrations/20261214_people_search.sql                  ← this file
-- Safe to run more than once.
-- ============================================================================
-- NorCalHunt · People search (Friends tab search box).
--
-- nch_people_search(q, lim) — find other hunters by display name or @handle.
--   * Signed-in only. EXECUTE is revoked from public / anon and granted to
--     authenticated; the body also returns nothing when auth.uid() is null.
--   * Returns PUBLIC profile columns only: user_id, handle, display_name,
--     home_area. Never user_types, logbook_privacy, timestamps, and there is
--     no email / phone on nch_profiles anyway (auth.users is never touched).
--     Logbook privacy is not consulted: private hunters still show up, but
--     search carries no stats or logs. Their profile screen applies the
--     existing nch_visible_hunts() rules.
--   * Excludes the caller.
--   * Case-insensitive partial match (substring) on handle or display name.
--     A leading "@" is ignored. LIKE wildcards in the query (\ % _) are
--     escaped, so "%" or "_" match literally. The query is trimmed to 40
--     chars, at least 2 are required, and lim is clamped to 1..20.
--   * SECURITY INVOKER: the 20261113 policy "signed-in hunters read profiles"
--     already lets authenticated users read nch_profiles, so no definer
--     rights are needed. search_path is pinned to ''.
--   * There's no block table in the schema yet, so nothing to filter. When
--     one lands, add `and not exists (select 1 from public.<blocks> ...)`
--     in both directions here.
--
-- pg_trgm GIN indexes on lower(handle) / lower(display_name) make the
-- '%term%' match an index scan instead of a full scan.
--
-- The older nch_search_hunters() from 20261113 is left as is (the app falls
-- back to it while this function isn't deployed).

begin;

-- Supabase keeps extensions in the "extensions" schema.
create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;

create index if not exists nch_profiles_handle_trgm
  on public.nch_profiles using gin (lower(handle) extensions.gin_trgm_ops);
create index if not exists nch_profiles_display_name_trgm
  on public.nch_profiles using gin (lower(display_name) extensions.gin_trgm_ops);

create or replace function public.nch_people_search(q text, lim integer default 20)
returns table (user_id uuid, handle text, display_name text, home_area text)
language sql stable security invoker set search_path = '' as $$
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
  order by
    coalesce(lower(p.handle) = e.s, false) desc,
    coalesce(lower(p.handle) like e.esc || '%' escape '\', false) desc,
    coalesce(lower(p.display_name) like e.esc || '%' escape '\', false) desc,
    lower(coalesce(nullif(btrim(p.display_name), ''), p.handle)) asc,
    p.user_id
  limit least(greatest(coalesce(lim, 20), 1), 20);
$$;

revoke all on function public.nch_people_search(text, integer) from public, anon;
grant execute on function public.nch_people_search(text, integer) to authenticated;

commit;
