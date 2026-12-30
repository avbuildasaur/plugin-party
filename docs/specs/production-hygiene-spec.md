# Plugin Party — production hygiene spec

Status: ready for implementation
Scope: the issues a staff review would mark, fixed without changing screens, flows, or copy
Out of scope: wallet redesign, sound-bucket privacy, username tips, new features
Repo: https://github.com/avbuildasaur/plugin-party
Baseline: main

Do not redesign. Do not restyle. Do not rename a button, a tab, or a route. A producer who uses the app today should not notice a difference, except that a failed save can now say so, and a stranger can no longer read a job conversation.

## Ship in this order

1. HYG-01 job conversation privacy.
2. HYG-02 profile columns, dual-read so nothing breaks.
3. HYG-03 live dollar rate with the old constant as fallback.
4. HYG-04 length caps that match what the client already sends.
5. HYG-05 silent failures become a sentence, using error slots that already exist.
6. HYG-06 CI runs the tests that already exist.
7. HYG-07 safe response headers.
8. HYG-08 schema files the existing migrator can apply.
9. HYG-09 write volume limits that do not reject a normal session.
10. HYG-10 comments that name the live auth and the seed denylist. No deletions.

Stop after each item and confirm the matching screen still works before the next.

## Must keep working

- Discord, magic link, and wallet sign-in.
- Guest browse of plugins, notes, guides, and sounds.
- The job board list, posting a job, applying, accepting, and the thread a poster or worker already has.
- Profile edit, tip address publish, payout methods.
- Dollar display on bounties and the wallet. Same layout. Sats still show.
- Ranking, gas, feed, start flow, song of the day.
- The preview chrome inside the builder. It already noops when the app is not embedded. Leave it.
- The seed-profile hide list. It is not a sign-in path. Leave the ids.

## HYG-01 — Job conversations are private

Priority: P0
Depends on: none

`jobs` stays public. A guest can still see the board.
`job_threads` and `job_messages` are not public.

Replace the open read policies:

```sql
revoke select on public.job_threads, public.job_messages from anon;

drop policy if exists job_threads_read on public.job_threads;
create policy job_threads_read on public.job_threads for select to authenticated using (
  auth.uid() = worker_id
  or exists (
    select 1 from public.jobs j
    where j.id = job_id and j.poster_id = auth.uid()
  )
);

drop policy if exists job_messages_read on public.job_messages;
create policy job_messages_read on public.job_messages for select to authenticated using (
  exists (
    select 1 from public.job_threads t
    join public.jobs j on j.id = t.job_id
    where t.id = thread_id
      and (t.worker_id = auth.uid() or j.poster_id = auth.uid())
  )
);
```

The client already fetches with `select("*")` and filters by thread. After this, it simply receives fewer rows. Do not change the fetch or the thread UI.

Acceptance:
- A guest still sees every job on the board.
- A poster still sees every thread and message on their own job.
- A worker still sees their own thread and its messages.
- A signed-in user who is neither cannot read that thread or its messages.
- Applying, accepting, declining, and replying still work.

## HYG-02 — Profile fields get columns, old bios still read

Priority: P0
Depends on: none

Add columns. Do not drop `bio`. Do not stop writing the existing marks until a later pass.

```sql
alter table public.profiles add column if not exists tip_address text;
alter table public.profiles add column if not exists tipping_enabled boolean not null default false;
alter table public.profiles add column if not exists joined_at timestamptz;
alter table public.profiles add column if not exists payouts jsonb not null default '[]'::jsonb;
alter table public.profiles add column if not exists preferred_payout text;
```

Backfill once from the marks already in `bio`, using the same parse rules as `readProfileMeta`. Leave the bio text as it is.

Read path: prefer the column when it is set. If the column is null, fall back to `readProfileMeta`. A row written before this change still shows its tip address and join date.

Write path: write the column and the mark together, in the same update. A half-updated row still reads.

Do not change the profile form, the tip toggle, or the payout list.

Acceptance:
- An old profile with only marks still shows its tip address.
- Saving a bio does not clear the tip address.
- Saving a tip address does not clear the bio text.
- Two saves in a row do not drop payouts.

## HYG-03 — Dollars use a live rate, and never go blank

Priority: P0
Depends on: none

`formatUsd` and `satsFromUsd` keep their signatures and their call sites.

Add a small rate module:
- Fetch the BTCUSD spot once per session from one public endpoint.
- Cache it in memory for 10 minutes.
- On any failure, use the existing `49300` constant.
- When the fallback is in use, the dollar figure is unchanged in layout. No new label on the bounty card. The confirm step of a send may say "approximate" in the existing muted line, and only there.

Do not add a price ticker. Do not change the bounty form.

Acceptance:
- With the network blocked, bounties and the wallet still show a dollar figure.
- With the network up, the figure tracks the fetched rate.
- No screen gains a new control.

## HYG-04 — Length caps match what the app already sends

Priority: P1
Depends on: none

Add checks. Truncate on the client before insert so a normal post never hits the check.

- notes.body, guides.body, job_messages.body: 2000
- guides.title, clips.title: 120
- profiles.bio: 500
- jobs title fields already capped in the client: keep that cap, add the same check in SQL

Client trims to the cap before the write. The user sees the same composer. A paste that is too long is cut, not rejected with a database error.

Acceptance:
- A normal note, guide, and job message still save.
- A 10,000 character paste is stored at the cap and does not error.

## HYG-05 — A failed save says so

Priority: P1
Depends on: none

Do not add a toast system. Do not add a new banner.

Where a component already has an error string, an empty `catch` that used to clear it now sets that string to a short sentence: "Couldn't save that. Try again."

Where there is no error slot, log once with `console.error` and leave the screen as it is. Do not invent UI.

Touch only the empty catches in:
- job-board.tsx
- receive-tips.tsx
- upvote.tsx
- auth-gate.tsx
- the save paths in remote.ts that currently return null on failure

Wallet catches that already set a status line stay as they are.

Acceptance:
- A forced save failure on a note or a vote shows the existing error text.
- No new element appears on a successful save.
- Sign-in error text is unchanged.

## HYG-06 — CI runs the tests

Priority: P1
Depends on: none

Add `.github/workflows/ci.yml`. On pull request and on push to main it runs:

- `npm test`
- `npm run typecheck`

Add `src/lib/ranking.test.ts` to the `test` script. It is already a node:test file and is currently not run.

Do not add branch protection in this change. That is a GitHub setting, not a file.

Acceptance:
- The workflow file is valid.
- `npm test` locally includes the ranking tests and passes.

## HYG-07 — Safe headers, no strict CSP yet

Priority: P1
Depends on: none

Add headers in `vercel.json`. Do not add a Content-Security-Policy in this pass. A strict CSP will break fonts, the wallet runtime, or Supabase, and this spec does not allow that.

```json
"headers": [
  {
    "source": "/(.*)",
    "headers": [
      { "key": "X-Content-Type-Options", "value": "nosniff" },
      { "key": "Referrer-Policy", "value": "strict-origin-when-cross-origin" },
      { "key": "X-Frame-Options", "value": "SAMEORIGIN" }
    ]
  }
]
```

Leave the existing installCommand in place.

Acceptance:
- The site still loads, fonts still load, sign-in still completes, the wallet still unlocks.
- Response headers include the three above.

## HYG-08 — Schema the repo can rebuild

Priority: P1
Depends on: HYG-01, HYG-02, HYG-04

The app already has `scripts/migrate.mjs`. It applies files in `migrations/` when `DATABASE_URL` is set, and skips when it is not.

Add one new file, `migrations/001_hygiene.sql`, containing the SQL from HYG-01, HYG-02, and HYG-04. Idempotent. `if not exists`, `drop policy if exists`, `add column if not exists`.

Also update `supabase/schema.sql` and `supabase/jobs.sql` so a hand paste stays in sync.

Do not require `DATABASE_URL`. Do not change the skip behavior. Production that has no `DATABASE_URL` is unchanged until the SQL is pasted once in the Supabase editor.

Acceptance:
- `npm run build` still succeeds with no `DATABASE_URL`.
- With `DATABASE_URL` set, the new file applies once and is recorded in `_migrations`.
- Running it twice does not error.

## HYG-09 — Write volume, without blocking a normal session

Priority: P2
Depends on: HYG-04

A normal session is: a few notes, a few gas votes, one or two job posts, a thread of messages.

Add a security-definer count, called from the insert policy, for these tables only: notes, guides, gas, jobs, job_messages.

- notes, guides, gas, job_messages: 30 inserts per user per 10 minutes
- jobs: 10 inserts per user per 10 minutes

Over the limit, the insert fails. The client shows the HYG-05 sentence. Do not add a countdown or a new screen.

Do not limit reads. Do not limit ranking updates. Do not limit profile edits.

Acceptance:
- A normal session never hits the limit.
- A loop of 40 notes in a minute is rejected.
- Ranking a plugin still works with no new error.

## HYG-10 — Name what is live. Delete nothing.

Priority: P2
Depends on: none

Do not delete `src/lib/auth/`. Do not delete `mock-accounts.ts`. Do not unmount `PreviewHostBridge` or `AuthProvider`.

Add a comment at the top of `src/lib/auth/provider.tsx`: Supabase is the live sign-in. This provider is a passthrough and is not a second login.

Add a comment at the top of `src/lib/mock-accounts.ts`: these ids are seed profiles to hide from feeds. They are not a sign-in path.

In `src/lib/store.ts`, above the persist call, add a comment: the server is the source of truth. Persisted state is a cache and is replaced by `refreshFromServer`.

No other change in this item.

Acceptance:
- Sign-in works as before.
- Seed profiles stay hidden.
- The builder preview still navigates.

## Files to touch

- supabase/jobs.sql
- supabase/schema.sql
- migrations/001_hygiene.sql
- src/lib/remote.ts
- src/lib/job-board.ts
- src/lib/jobs-remote.ts
- src/components/job-board.tsx
- src/components/upvote.tsx
- src/components/receive-tips.tsx
- src/components/auth-gate.tsx
- src/lib/auth/provider.tsx
- src/lib/mock-accounts.ts
- src/lib/store.ts
- package.json
- vercel.json
- .github/workflows/ci.yml

Do not put a service role key in the client. Do not log passwords, seeds, or invoices.

## Gaps that remain

- Content-Security-Policy is not in this pass. The three headers above are the safe set.
- Branch protection is a GitHub setting. This spec only adds the workflow that a protection rule would call.
- The bio marks are still written. Columns are the new source. A later pass can stop writing marks once every row is backfilled.
- Rate limits are per user, not per IP. A signed-out guest cannot write these tables today.
- `src/lib/auth/` stays. It is unused for sign-in and left in place so this pass cannot break a preview or a script that imports it.
- Production does not change until `migrations/001_hygiene.sql` is applied, either by `DATABASE_URL` on deploy or by one paste in the Supabase SQL editor.

## Done when

- A stranger cannot read a job thread or its messages. The two parties still can.
- An old profile still shows its tip address, and a new save writes the column.
- Dollars still render when the price fetch fails.
- A too-long paste is cut, not rejected.
- A failed save on a note or a vote says so, in a slot that already existed.
- `npm test` runs the ranking tests. The workflow file is present.
- The three headers are set and the app still loads.
- No screen, button, or sentence a producer sees has moved, except the new failure sentence.
