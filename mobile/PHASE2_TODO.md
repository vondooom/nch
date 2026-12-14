# Phase 2 — not built yet

Left out of Build 8 on purpose. Keep each item small and privacy-first.

## Before shipping trips to everyone
- [x] **Apply `supabase/migrations/20261209_trips.sql`** — applied to buphicdjkmmswuifmkyo 2026-12-09 after review (RLS: members-only on every trips table; invite preview RPC returns name/type/date/count only). Until it's applied, trips stay on the phone — sync sees "table not found" once and stops quietly.
- [ ] After applying: sign in on two phones, create a trip, join by `norcalhunt://trip/<code>`, check RSVP / checklist claims / updates / pins sync both ways, and that a non-member gets nothing but the preview.

## Features
- [ ] **Live location sharing on a trip** — one Pro member turns it on for that trip; positions go through the service only (never public, never outside the trip, auto-off when the trip ends).
- [ ] **Background location** (needed by the above; separate OS permission + clear explanation).
- [ ] **Route recording** (track a walk-in / boat run; save to the trip as waypoints).
- [ ] **Offline maps** (download a refuge / area for no-signal marshes).
- [ ] **GPX import / export** (pins, waypoints, routes).
- [ ] **Payments / Pro** (gate live location and other Pro items).

## Loose ends found in the Build 8 polish pass
- [ ] `eas.json` uses `"appVersionSource": "remote"` and production `"autoIncrement": true`, so EAS's remote counter — not `app.json` (iOS `buildNumber` 9 / Android `versionCode` 5) — decides the real build numbers. Run `eas build:version:get` / `eas build:version:set` before the next store build so they line up.
- [ ] The local `android/` prebuild (gitignored) still has `versionCode 1` in `android/app/build.gradle`; bump it (or re-run prebuild and re-apply the signing patch) before the next sideload APK.
- [ ] Hunt Score card says "Tomorrow's" but scores current live weather + CDFW reports; switch to the forecast for tomorrow morning when the weather call carries it.
