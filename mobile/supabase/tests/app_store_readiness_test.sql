-- App Store readiness verification (20261215_app_store_readiness.sql):
-- block, report, account deletion. Self-cleaning: one transaction ending in
-- ROLLBACK. Run as postgres (Management API query endpoint). The last SELECT
-- returns one row per check: name, expected, actual, pass.
--
-- Fake users (random uuids, @example.invalid):
--   A — gets deleted. Owns trip T (B is a member), group G (B is a member),
--       hunt logs, an auth.identities row, a follow to/from B, is a member of
--       C's trip T2 and claimed an item there, filed a report.
--   B — bystander / control.
--   C — blocks A. Has a public hunt log.

begin;

create temp table ar_ids (n text primary key, id uuid not null, handle text not null);
create temp table ar_r (seq serial, name text, expected text, actual text);
grant select on ar_ids to anon, authenticated;
grant insert, select on ar_r to anon, authenticated;
grant usage on sequence ar_r_seq_seq to anon, authenticated;

insert into ar_ids
select n, gen_random_uuid(), 'art' || n || substr(md5(random()::text), 1, 8)
from unnest(array['a', 'b', 'c', 't', 't2', 'g']) n;

-- ── fixtures (as postgres) ─────────────────────────────────────────────────
insert into auth.users (instance_id, id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                        confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated',
       handle || '@example.invalid', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', ''
from ar_ids where n in ('a', 'b', 'c');

insert into auth.identities (id, user_id, provider, provider_id, identity_data, created_at, updated_at)
select gen_random_uuid(), id, 'email', id::text, jsonb_build_object('sub', id::text, 'email', handle || '@example.invalid'), now(), now()
from ar_ids where n = 'a';

insert into public.nch_profiles (user_id, handle, display_name, home_area, user_types, logbook_privacy)
select id, handle, 'Readiness ' || upper(n), 'Testville', array['refuge_rat'], 'public'
from ar_ids where n in ('a', 'b', 'c');

-- A <-> B friends, A <-> C friends.
insert into public.nch_follows (follower_id, followee_id, status)
select x.id, y.id, 'accepted' from ar_ids x, ar_ids y
where (x.n, y.n) in (('a', 'b'), ('b', 'a'), ('a', 'c'), ('c', 'a'));

insert into public.hunt_logs (id, hunt_date, payload, user_id, visibility)
select 'art-' || n || '-' || id, current_date, '{"notes":"x"}'::jsonb, id, 'public' from ar_ids where n in ('a', 'c');

insert into public.nch_trips (id, name, trip_type, start_at, owner_id)
select t.id, 'A trip', 'hunt', now(), a.id from ar_ids t, ar_ids a where t.n = 't' and a.n = 'a';
insert into public.nch_trips (id, name, trip_type, start_at, owner_id)
select t.id, 'C trip', 'hunt', now(), c.id from ar_ids t, ar_ids c where t.n = 't2' and c.n = 'c';
insert into public.nch_trip_members (trip_id, user_id, role, rsvp, via, display_name)
select t.id, b.id, 'member', 'going', 'friend', 'B' from ar_ids t, ar_ids b where t.n = 't' and b.n = 'b'
union all
select t.id, a.id, 'member', 'going', 'friend', 'A' from ar_ids t, ar_ids a where t.n = 't2' and a.n = 'a';
insert into public.nch_trip_items (trip_id, label, added_by, claimed_by)
select t.id, 'Decoys', c.id, a.id from ar_ids t, ar_ids c, ar_ids a where t.n = 't2' and c.n = 'c' and a.n = 'a';

insert into public.hunt_groups (id, name, owner_id, group_type, invite_code)
select g.id, 'Readiness club', a.id, 'duck_club', translate(upper(substr(md5(random()::text), 1, 3)), '01', 'XY') || '-' || translate(upper(substr(md5(random()::text), 1, 3)), '01', 'XY')
from ar_ids g, ar_ids a where g.n = 'g' and a.n = 'a';
insert into public.hunt_group_members (group_id, user_id, role)
select g.id, b.id, 'member' from ar_ids g, ar_ids b where g.n = 'g' and b.n = 'b';

create function pg_temp.ar_try(p_name text, p_expected text, p_sql text) returns void
language plpgsql as $$
declare n bigint;
begin
  begin
    execute p_sql;
    get diagnostics n = row_count;
    insert into ar_r (name, expected, actual) values (p_name, p_expected, 'ok:' || n);
  exception when others then
    insert into ar_r (name, expected, actual) values (p_name, p_expected, 'denied:' || sqlstate);
  end;
end $$;
create function pg_temp.ar_val(p_name text, p_expected text, p_sql text) returns void
language plpgsql as $$
declare v text;
begin
  begin
    execute p_sql into v;
    insert into ar_r (name, expected, actual) values (p_name, p_expected, coalesce(v, 'null'));
  exception when others then
    insert into ar_r (name, expected, actual) values (p_name, p_expected, 'denied:' || sqlstate);
  end;
end $$;
grant execute on function pg_temp.ar_try(text, text, text) to anon, authenticated;
grant execute on function pg_temp.ar_val(text, text, text) to anon, authenticated;

create function pg_temp.ar_as(who text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', id, 'role', 'authenticated')::text, true)
       || set_config('request.jwt.claim.sub', id::text, true) from ar_ids where n = who;
$$;

-- ── anon ───────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', '{"role":"anon"}', true), set_config('request.jwt.claim.sub', '', true);
set local role anon;
select pg_temp.ar_try('anon: rpc nch_delete_my_account', 'denied:42501', 'select public.nch_delete_my_account()');
select pg_temp.ar_try('anon: rpc nch_block_user',        'denied:42501', $q$select public.nch_block_user((select id from ar_ids where n = 'a'))$q$);
select pg_temp.ar_try('anon: select nch_blocks',         'denied:42501', 'select * from public.nch_blocks');
select pg_temp.ar_try('anon: insert nch_reports',        'denied:42501', $q$insert into public.nch_reports (target_type, target_id, reason) values ('profile', 'x', 'spam')$q$);
reset role;

-- ── C blocks A ─────────────────────────────────────────────────────────────
select pg_temp.ar_as('c');
set local role authenticated;
select pg_temp.ar_try('C: block self rejected',          'denied:22023', $q$select public.nch_block_user((select id from ar_ids where n = 'c'))$q$);
select pg_temp.ar_try('C: block A',                      'ok:1', $q$select public.nch_block_user((select id from ar_ids where n = 'a'))$q$);
select pg_temp.ar_try('C: block A again (no-op)',        'ok:1', $q$select public.nch_block_user((select id from ar_ids where n = 'a'))$q$);
select pg_temp.ar_val('C: reads own blocks',             '1', 'select count(*) from public.nch_blocks');
select pg_temp.ar_val('C: follows with A removed',       '0', $q$select count(*) from public.nch_follows where (select id from ar_ids where n = 'a') in (follower_id, followee_id)$q$);
select pg_temp.ar_try('C: follow A after block',         'denied:42501', $q$insert into public.nch_follows (follower_id, followee_id) values ((select id from ar_ids where n = 'c'), (select id from ar_ids where n = 'a'))$q$);
select pg_temp.ar_val('C: search finds A',               '0', $q$select count(*) from public.nch_people_search((select handle from ar_ids where n = 'a'), 20)$q$);
select pg_temp.ar_val('C: sees A log',                   '0', $q$select count(*) from public.nch_visible_hunts((select id from ar_ids where n = 'a'), 50)$q$);
select pg_temp.ar_val('C: search finds B (control)',     '1', $q$select count(*) from public.nch_people_search((select handle from ar_ids where n = 'b'), 20)$q$);
reset role;

-- ── A (blocked) ────────────────────────────────────────────────────────────
select pg_temp.ar_as('a');
set local role authenticated;
select pg_temp.ar_val('A: sees C''s block row',          '0', 'select count(*) from public.nch_blocks');
select pg_temp.ar_val('A: search finds C',               '0', $q$select count(*) from public.nch_people_search((select handle from ar_ids where n = 'c'), 20)$q$);
select pg_temp.ar_val('A: sees C log',                   '0', $q$select count(*) from public.nch_visible_hunts((select id from ar_ids where n = 'c'), 50)$q$);
select pg_temp.ar_try('A: follow C',                     'denied:42501', $q$insert into public.nch_follows (follower_id, followee_id) values ((select id from ar_ids where n = 'a'), (select id from ar_ids where n = 'c'))$q$);
select pg_temp.ar_try('A: delete C''s block row',        'ok:0', 'delete from public.nch_blocks');
select pg_temp.ar_try('A: forge block as C',             'denied:42501', $q$insert into public.nch_blocks (blocker_id, blocked_id) values ((select id from ar_ids where n = 'c'), (select id from ar_ids where n = 'b'))$q$);
select pg_temp.ar_try('A: file report on C',             'ok:1', $q$insert into public.nch_reports (target_type, target_id, reason, details) values ('profile', (select id::text from ar_ids where n = 'c'), 'harassment', 'test')$q$);
select pg_temp.ar_try('A: report as B (forged)',         'denied:42501', $q$insert into public.nch_reports (reporter_id, target_type, target_id, reason) values ((select id from ar_ids where n = 'b'), 'profile', 'x', 'spam')$q$);
select pg_temp.ar_try('A: report bad reason',            'denied:23514', $q$insert into public.nch_reports (target_type, target_id, reason) values ('profile', 'x', 'meh')$q$);
select pg_temp.ar_try('A: read reports',                 'denied:42501', 'select * from public.nch_reports');
select pg_temp.ar_try('A: update reports',               'denied:42501', $q$update public.nch_reports set reason = 'spam'$q$);
select pg_temp.ar_try('A: delete reports',               'denied:42501', 'delete from public.nch_reports');
reset role;

-- ── B: still sees A (no block between them), A's log ──────────────────────
select pg_temp.ar_as('b');
set local role authenticated;
select pg_temp.ar_val('B: search finds A',               '1', $q$select count(*) from public.nch_people_search((select handle from ar_ids where n = 'a'), 20)$q$);
select pg_temp.ar_val('B: sees C log (control)',         '1', $q$select count(*) from public.nch_visible_hunts((select id from ar_ids where n = 'c'), 50)$q$);
reset role;

-- ── C unblocks A ───────────────────────────────────────────────────────────
select pg_temp.ar_as('c');
set local role authenticated;
select pg_temp.ar_try('C: unblock A',                    'ok:1', $q$delete from public.nch_blocks where blocked_id = (select id from ar_ids where n = 'a')$q$);
select pg_temp.ar_val('C: search finds A after unblock', '1', $q$select count(*) from public.nch_people_search((select handle from ar_ids where n = 'a'), 20)$q$);
select pg_temp.ar_try('C: re-block A',                   'ok:1', $q$select public.nch_block_user((select id from ar_ids where n = 'a'))$q$);
reset role;

-- ── A deletes their account ────────────────────────────────────────────────
select pg_temp.ar_as('a');
set local role authenticated;
select pg_temp.ar_try('A: nch_delete_my_account()',      'ok:1', 'select public.nch_delete_my_account()');
reset role;

-- As postgres: A is gone everywhere, B and C are intact.
select pg_temp.ar_val('gone: auth.users A',          '0', $q$select count(*) from auth.users where id = (select id from ar_ids where n = 'a')$q$);
select pg_temp.ar_val('gone: auth.identities A',     '0', $q$select count(*) from auth.identities where user_id = (select id from ar_ids where n = 'a')$q$);
select pg_temp.ar_val('gone: nch_profiles A',        '0', $q$select count(*) from public.nch_profiles where user_id = (select id from ar_ids where n = 'a')$q$);
select pg_temp.ar_val('gone: hunt_logs A',           '0', $q$select count(*) from public.hunt_logs where user_id = (select id from ar_ids where n = 'a')$q$);
select pg_temp.ar_val('gone: follows A',             '0', $q$select count(*) from public.nch_follows where (select id from ar_ids where n = 'a') in (follower_id, followee_id)$q$);
select pg_temp.ar_val('gone: blocks A',              '0', $q$select count(*) from public.nch_blocks where (select id from ar_ids where n = 'a') in (blocker_id, blocked_id)$q$);
select pg_temp.ar_val('gone: A''s trip T',           '0', $q$select count(*) from public.nch_trips where id = (select id from ar_ids where n = 't')$q$);
select pg_temp.ar_val('gone: T members (B row)',     '0', $q$select count(*) from public.nch_trip_members where trip_id = (select id from ar_ids where n = 't')$q$);
select pg_temp.ar_val('gone: A in C''s trip T2',     '0', $q$select count(*) from public.nch_trip_members where user_id = (select id from ar_ids where n = 'a')$q$);
select pg_temp.ar_val('kept: T2 item, unclaimed',    'null', $q$select claimed_by::text from public.nch_trip_items where trip_id = (select id from ar_ids where n = 't2')$q$);
select pg_temp.ar_val('gone: A''s group G',          '0', $q$select count(*) from public.hunt_groups where id = (select id from ar_ids where n = 'g')$q$);
select pg_temp.ar_val('gone: G memberships',         '0', $q$select count(*) from public.hunt_group_members where group_id = (select id from ar_ids where n = 'g')$q$);
select pg_temp.ar_val('kept: A''s report, anonymised','null', $q$select reporter_id::text from public.nch_reports where target_id = (select id::text from ar_ids where n = 'c')$q$);
select pg_temp.ar_val('kept: B and C users',         '2', $q$select count(*) from auth.users where id in (select id from ar_ids where n in ('b', 'c'))$q$);
select pg_temp.ar_val('kept: C trip T2',             '1', $q$select count(*) from public.nch_trips where id = (select id from ar_ids where n = 't2')$q$);
select pg_temp.ar_val('kept: C hunt log',            '1', $q$select count(*) from public.hunt_logs where user_id = (select id from ar_ids where n = 'c')$q$);

select seq, name, expected, actual, (expected = actual) as pass,
       (select string_agg(id::text, ',' order by n) from ar_ids where n in ('a', 'b', 'c')) as fake_user_ids
from ar_r order by seq;

rollback;
