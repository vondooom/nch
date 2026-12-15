-- Security lockdown verification (20261215_security_lockdown.sql).
-- Self-cleaning: everything runs in one transaction that ends in ROLLBACK.
-- Run as postgres (SQL editor / Management API query endpoint). The last
-- SELECT before ROLLBACK returns one row per check: name, expected, actual, pass.
--
-- Fake users A, B, C (random uuids, @example.invalid emails):
--   A owns trip T (B is a member, C is not), group G (duck_club, B = manager),
--   a private (only_me) and a friends-only hunt log, a group invite (role member).
--   A and B are friends (mutual accepted follows). C owns trip T2.

begin;

create temp table lk_ids (n text primary key, id uuid not null, handle text not null);
create temp table lk_r (seq serial, name text, expected text, actual text);
grant select on lk_ids to anon, authenticated;
grant insert, select on lk_r to anon, authenticated;
grant usage on sequence lk_r_seq_seq to anon, authenticated;

insert into lk_ids
select n, gen_random_uuid(), 'lkt' || n || substr(md5(random()::text), 1, 8)
from unnest(array['a', 'b', 'c', 't', 't2', 'g']) n;

-- ── fixtures (as postgres) ─────────────────────────────────────────────────
insert into auth.users (instance_id, id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated',
       handle || '@example.invalid', '{}'::jsonb, '{}'::jsonb, now(), now()
from lk_ids where n in ('a', 'b', 'c');

insert into public.nch_profiles (user_id, handle, display_name, home_area, user_types, logbook_privacy)
select id, handle, 'Lockdown ' || upper(n), 'Testville', array['refuge_rat'], 'friends'
from lk_ids where n in ('a', 'b', 'c')
on conflict (user_id) do nothing;

insert into public.nch_follows (follower_id, followee_id, status)
select a.id, b.id, 'accepted' from lk_ids a, lk_ids b where a.n = 'a' and b.n = 'b'
union all
select b.id, a.id, 'accepted' from lk_ids a, lk_ids b where a.n = 'a' and b.n = 'b';

insert into public.nch_trips (id, name, trip_type, start_at, owner_id, meet_label, meet_lat, meet_lng)
select t.id, 'Lockdown trip', 'hunt', now(), a.id, 'Secret meet', 39.1, -121.9 from lk_ids t, lk_ids a where t.n = 't' and a.n = 'a';
insert into public.nch_trips (id, name, trip_type, start_at, owner_id)
select t.id, 'C trip', 'hunt', now(), c.id from lk_ids t, lk_ids c where t.n = 't2' and c.n = 'c';

insert into public.nch_trip_members (trip_id, user_id, role, rsvp, via, display_name)
select t.id, b.id, 'member', 'pending', 'friend', 'B' from lk_ids t, lk_ids b where t.n = 't' and b.n = 'b';

insert into public.nch_trip_invites (code, trip_id, created_by)
select translate(upper(substr(md5(random()::text), 1, 4)), '01', 'XY') || '-' || translate(upper(substr(md5(random()::text), 1, 4)), '01', 'XY'), t.id, a.id from lk_ids t, lk_ids a where t.n = 't' and a.n = 'a';

insert into public.nch_trip_pins (trip_id, label, lat, lng, kind, added_by)
select t.id, 'B pin', 39.2, -121.8, 'pin', b.id from lk_ids t, lk_ids b where t.n = 't' and b.n = 'b';

insert into public.hunt_logs (id, team_code, hunt_date, payload, user_id, visibility)
select 'lkt-private-' || a.id, null, current_date, '{"notes":"private"}'::jsonb, a.id, 'only_me' from lk_ids a where a.n = 'a'
union all
select 'lkt-friends-' || a.id, null, current_date, '{"notes":"friends"}'::jsonb, a.id, 'friends' from lk_ids a where a.n = 'a';

insert into public.hunt_groups (id, name, owner_id, group_type, invite_code)
select g.id, 'Lockdown club', a.id, 'duck_club', translate(upper(substr(md5(random()::text), 1, 3)), '01', 'XY') || '-' || translate(upper(substr(md5(random()::text), 1, 3)), '01', 'XY')
from lk_ids g, lk_ids a where g.n = 'g' and a.n = 'a';
insert into public.hunt_group_members (group_id, user_id, role)
select g.id, b.id, 'manager' from lk_ids g, lk_ids b where g.n = 'g' and b.n = 'b';

insert into public.nch_group_invites (group_id, code, role, created_by, expires_at)
select g.id, translate(upper(substr(md5(random()::text), 1, 5)), '01', 'XY') || '-' || translate(upper(substr(md5(random()::text), 1, 5)), '01', 'XY'), 'member', a.id, now() + interval '7 days'
from lk_ids g, lk_ids a where g.n = 'g' and a.n = 'a';

-- Helper: run a statement, record 'ok:<rows>' or 'denied:<sqlstate>'.
create function pg_temp.lk_try(p_name text, p_expected text, p_sql text) returns void
language plpgsql as $$
declare n bigint;
begin
  begin
    execute p_sql;
    get diagnostics n = row_count;
    insert into lk_r (name, expected, actual) values (p_name, p_expected, 'ok:' || n);
  exception when others then
    insert into lk_r (name, expected, actual) values (p_name, p_expected, 'denied:' || sqlstate);
  end;
end $$;
-- Helper: scalar query result as text.
create function pg_temp.lk_val(p_name text, p_expected text, p_sql text) returns void
language plpgsql as $$
declare v text;
begin
  begin
    execute p_sql into v;
    insert into lk_r (name, expected, actual) values (p_name, p_expected, coalesce(v, 'null'));
  exception when others then
    insert into lk_r (name, expected, actual) values (p_name, p_expected, 'denied:' || sqlstate);
  end;
end $$;
grant execute on function pg_temp.lk_try(text, text, text) to anon, authenticated;
grant execute on function pg_temp.lk_val(text, text, text) to anon, authenticated;

-- ── anon ───────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', '{"role":"anon"}', true), set_config('request.jwt.claim.sub', '', true);
set local role anon;
select pg_temp.lk_try('anon: select nch_profiles',        'denied:42501', 'select * from public.nch_profiles');
select pg_temp.lk_try('anon: select nch_trips',           'denied:42501', 'select * from public.nch_trips');
select pg_temp.lk_try('anon: select hunt_logs',           'denied:42501', 'select * from public.hunt_logs');
select pg_temp.lk_try('anon: select nch_trip_invites',    'denied:42501', 'select * from public.nch_trip_invites');
select pg_temp.lk_try('anon: select nch_group_invites',   'denied:42501', 'select * from public.nch_group_invites');
select pg_temp.lk_try('anon: select nch_trip_members',    'denied:42501', 'select * from public.nch_trip_members');
select pg_temp.lk_try('anon: insert hunt_logs',           'denied:42501', $q$insert into public.hunt_logs (id, hunt_date, payload) values ('lkt-anon', current_date, '{}')$q$);
select pg_temp.lk_try('anon: rpc nch_search_hunters',     'denied:42501', $q$select * from public.nch_search_hunters('lkt', 20)$q$);
select pg_temp.lk_try('anon: rpc nch_people_search',      'denied:42501', $q$select * from public.nch_people_search('lkt', 20)$q$);
select pg_temp.lk_try('anon: rpc nch_visible_hunts',      'denied:42501', 'select * from public.nch_visible_hunts(null, 50)');
select pg_temp.lk_try('anon: select auth.users',          'denied:42501', 'select email from auth.users');
reset role;

-- ── C (stranger) ───────────────────────────────────────────────────────────
select set_config('request.jwt.claims', json_build_object('sub', id, 'role', 'authenticated')::text, true),
       set_config('request.jwt.claim.sub', id::text, true) from lk_ids where n = 'c';
set local role authenticated;
select pg_temp.lk_val('C: sees A''s trip',               '0', $q$select count(*) from public.nch_trips where id = (select id from lk_ids where n = 't')$q$);
select pg_temp.lk_val('C: sees A''s trip members',       '0', $q$select count(*) from public.nch_trip_members where trip_id = (select id from lk_ids where n = 't')$q$);
select pg_temp.lk_val('C: sees A''s trip pins',          '0', $q$select count(*) from public.nch_trip_pins where trip_id = (select id from lk_ids where n = 't')$q$);
select pg_temp.lk_val('C: sees A''s trip invite',        '0', $q$select count(*) from public.nch_trip_invites where trip_id = (select id from lk_ids where n = 't')$q$);
select pg_temp.lk_val('C: sees A''s hunt logs (table)',  '0', $q$select count(*) from public.hunt_logs where user_id = (select id from lk_ids where n = 'a')$q$);
select pg_temp.lk_val('C: sees A''s hunt logs (rpc)',    '0', $q$select count(*) from public.nch_visible_hunts((select id from lk_ids where n = 'a'), 50)$q$);
select pg_temp.lk_val('C: sees A''s group',              '0', $q$select count(*) from public.hunt_groups where id = (select id from lk_ids where n = 'g')$q$);
select pg_temp.lk_val('C: sees A''s group invites',      '0', $q$select count(*) from public.nch_group_invites where group_id = (select id from lk_ids where n = 'g')$q$);
select pg_temp.lk_val('C: sees A/B follows',             '0', $q$select count(*) from public.nch_follows where follower_id in (select id from lk_ids where n in ('a','b'))$q$);
select pg_temp.lk_try('C: select auth.users emails',     'denied:42501', 'select email from auth.users');
select pg_temp.lk_try('C: hijack own T2 row -> trip T',  'denied:42501', $q$update public.nch_trip_members set trip_id = (select id from lk_ids where n = 't') where trip_id = (select id from lk_ids where n = 't2') and user_id = (select id from lk_ids where n = 'c')$q$);
select pg_temp.lk_try('C: self-promote role in T2',      'denied:42501', $q$update public.nch_trip_members set role = 'member' where trip_id = (select id from lk_ids where n = 't2') and user_id = (select id from lk_ids where n = 'c')$q$);
select pg_temp.lk_try('C: insert self into trip T',      'denied:42501', $q$insert into public.nch_trip_members (trip_id, user_id, role, rsvp, via) values ((select id from lk_ids where n = 't'), (select id from lk_ids where n = 'c'), 'member', 'pending', 'friend')$q$);
select pg_temp.lk_try('C: create trip owned by A',       'denied:42501', $q$insert into public.nch_trips (name, trip_type, start_at, owner_id) values ('x', 'hunt', now(), (select id from lk_ids where n = 'a'))$q$);
select pg_temp.lk_try('C: insert hunt log as A',         'denied:42501', $q$insert into public.hunt_logs (id, hunt_date, payload, user_id) values ('lkt-forged', current_date, '{}', (select id from lk_ids where n = 'a'))$q$);
select pg_temp.lk_try('C: update A''s hunt logs',        'ok:0',         $q$update public.hunt_logs set payload = '{}' where user_id = (select id from lk_ids where n = 'a')$q$);
select pg_temp.lk_try('C: update A''s profile',          'ok:0',         $q$update public.nch_profiles set display_name = 'pwned' where user_id = (select id from lk_ids where n = 'a')$q$);
select pg_temp.lk_try('C: delete A''s trip',             'ok:0',         $q$delete from public.nch_trips where id = (select id from lk_ids where n = 't')$q$);
select pg_temp.lk_try('C: forge follow A->C',            'denied:42501', $q$insert into public.nch_follows (follower_id, followee_id, status) values ((select id from lk_ids where n = 'a'), (select id from lk_ids where n = 'c'), 'accepted')$q$);
select pg_temp.lk_try('C: join group G as member',       'denied:42501', $q$insert into public.hunt_group_members (group_id, user_id, role) values ((select id from lk_ids where n = 'g'), (select id from lk_ids where n = 'c'), 'member')$q$);
select pg_temp.lk_val('C: search_hunters columns',       'display_name,handle,home_area,user_id',
  $q$select string_agg(k, ',' order by k) from (select distinct jsonb_object_keys(to_jsonb(s)) k from public.nch_search_hunters((select handle from lk_ids where n = 'a'), 20) s) x$q$);
select pg_temp.lk_val('C: people_search columns',        'display_name,handle,home_area,user_id',
  $q$select string_agg(k, ',' order by k) from (select distinct jsonb_object_keys(to_jsonb(s)) k from public.nch_people_search((select handle from lk_ids where n = 'a'), 20) s) x$q$);
select pg_temp.lk_val('C: search_hunters finds A',       '1', $q$select count(*) from public.nch_search_hunters((select handle from lk_ids where n = 'a'), 20)$q$);
select pg_temp.lk_val('C: search_hunters excludes self', '0', $q$select count(*) from public.nch_search_hunters((select handle from lk_ids where n = 'c'), 20)$q$);
select pg_temp.lk_val('C: people_search excludes self',  '0', $q$select count(*) from public.nch_people_search((select handle from lk_ids where n = 'c'), 20)$q$);
select pg_temp.lk_val('C: search "%" wildcard literal',  '0', $q$select count(*) from public.nch_search_hunters('%%', 20)$q$);
select pg_temp.lk_val('C: search lim clamp (lkt, 999)',  'true', $q$select count(*) <= 20 from public.nch_search_hunters('lkt', 999)$q$);
reset role;

-- ── B (trip member, friend of A, manager in G) ─────────────────────────────
select set_config('request.jwt.claims', json_build_object('sub', id, 'role', 'authenticated')::text, true),
       set_config('request.jwt.claim.sub', id::text, true) from lk_ids where n = 'b';
set local role authenticated;
select pg_temp.lk_val('B: reads trip T',                 '1', $q$select count(*) from public.nch_trips where id = (select id from lk_ids where n = 't')$q$);
select pg_temp.lk_val('B: reads T members',              '2', $q$select count(*) from public.nch_trip_members where trip_id = (select id from lk_ids where n = 't')$q$);
select pg_temp.lk_val('B: reads T invite code',          '1', $q$select count(*) from public.nch_trip_invites where trip_id = (select id from lk_ids where n = 't')$q$);
select pg_temp.lk_try('B: RSVP going (legit)',           'ok:1', $q$update public.nch_trip_members set rsvp = 'going' where trip_id = (select id from lk_ids where n = 't') and user_id = (select id from lk_ids where n = 'b')$q$);
select pg_temp.lk_try('B: move member row to T2',        'denied:42501', $q$update public.nch_trip_members set trip_id = (select id from lk_ids where n = 't2') where trip_id = (select id from lk_ids where n = 't') and user_id = (select id from lk_ids where n = 'b')$q$);
select pg_temp.lk_try('B: re-attribute own pin',         'denied:42501', $q$update public.nch_trip_pins set added_by = (select id from lk_ids where n = 'a') where trip_id = (select id from lk_ids where n = 't')$q$);
select pg_temp.lk_try('B: edit own pin label (legit)',   'ok:1', $q$update public.nch_trip_pins set label = 'renamed' where trip_id = (select id from lk_ids where n = 't')$q$);
select pg_temp.lk_val('B: friend sees A friends log',    '1', $q$select count(*) from public.nch_visible_hunts((select id from lk_ids where n = 'a'), 50)$q$);
select pg_temp.lk_val('B: never sees A only_me log',     '0', $q$select count(*) from public.nch_visible_hunts((select id from lk_ids where n = 'a'), 50) where hunt_id like 'lkt-private-%'$q$);
select pg_temp.lk_val('B: only_me log via table',        '0', $q$select count(*) from public.hunt_logs where id like 'lkt-private-%'$q$);
select pg_temp.lk_try('B: rewrite follow A->B to C->B',  'denied:42501', $q$update public.nch_follows set follower_id = (select id from lk_ids where n = 'c') where follower_id = (select id from lk_ids where n = 'a') and followee_id = (select id from lk_ids where n = 'b')$q$);
select pg_temp.lk_try('B: decline A''s follow (legit)',  'ok:1', $q$update public.nch_follows set status = 'declined', responded_at = now() where follower_id = (select id from lk_ids where n = 'a') and followee_id = (select id from lk_ids where n = 'b')$q$);
select pg_temp.lk_try('B(manager): self-promote admin',  'ok:0', $q$update public.hunt_group_members set role = 'admin' where group_id = (select id from lk_ids where n = 'g') and user_id = (select id from lk_ids where n = 'b')$q$);
select pg_temp.lk_try('B(manager): add C as admin',      'denied:42501', $q$insert into public.hunt_group_members (group_id, user_id, role) values ((select id from lk_ids where n = 'g'), (select id from lk_ids where n = 'c'), 'admin')$q$);
select pg_temp.lk_try('B(manager): add C as member',     'ok:1', $q$insert into public.hunt_group_members (group_id, user_id, role) values ((select id from lk_ids where n = 'g'), (select id from lk_ids where n = 'c'), 'member')$q$);
select pg_temp.lk_try('B(manager): invite role->admin',  'denied:42501', $q$update public.nch_group_invites set role = 'admin' where group_id = (select id from lk_ids where n = 'g')$q$);
select pg_temp.lk_try('B(manager): revoke invite',       'ok:1', $q$update public.nch_group_invites set revoked_at = now() where group_id = (select id from lk_ids where n = 'g')$q$);
select pg_temp.lk_try('B: guest day with forged creator','denied:42501', $q$insert into public.guest_days (id, group_id, host_roster_id, guest_name, hunt_date, created_by) values ('lkt-gd', (select id from lk_ids where n = 'g'), 'x', 'g', current_date, (select id from lk_ids where n = 'a'))$q$);
reset role;

-- ── A (owner) ──────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', json_build_object('sub', id, 'role', 'authenticated')::text, true),
       set_config('request.jwt.claim.sub', id::text, true) from lk_ids where n = 'a';
set local role authenticated;
select pg_temp.lk_val('A: reads own only_me log',        '1', $q$select count(*) from public.hunt_logs where id like 'lkt-private-%'$q$);
select pg_temp.lk_val('A: reads own logbook_privacy',    'friends', $q$select logbook_privacy from public.nch_profiles where user_id = (select id from lk_ids where n = 'a')$q$);
select pg_temp.lk_try('A: edit own trip (legit)',        'ok:1', $q$update public.nch_trips set notes = 'n' where id = (select id from lk_ids where n = 't')$q$);
select pg_temp.lk_try('A(owner): promote C to admin',    'ok:1', $q$update public.hunt_group_members set role = 'admin' where group_id = (select id from lk_ids where n = 'g') and user_id = (select id from lk_ids where n = 'c')$q$);
reset role;

select seq, name, expected, actual, (expected = actual) as pass,
       (select id::text from lk_ids where n = 'a') || ',' || (select id::text from lk_ids where n = 'b') || ',' || (select id::text from lk_ids where n = 'c') as fake_user_ids
from lk_r order by seq;

rollback;
