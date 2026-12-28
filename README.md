# Plugin Party

**Live:** [https://pluginparty.grok.me/](https://pluginparty.grok.me/)

Plugin Party is a React app for producers. The product surface is a job board, a public feed, and a plugin catalog. Community-facing copy lives on the About page (`src/routes/about.tsx`). This file is the implementation map.

## Stack

- React 19, TypeScript, Vite, Tailwind
- TanStack Router file routes. The generated tree is `src/routeTree.gen.ts` and is committed.
- TanStack Start (`@tanstack/react-start` ~1.168.60)
- Zustand with `persist` for local rankings, posts, votes, and the job board (`src/lib/store.ts`, `src/lib/job-board.ts`)
- Supabase for auth, profile rows, and public audio buckets (`clips`, `sounds`)
- Wavelength (`@lightninglabs/wavelength-web` and `@lightninglabs/wavelength-react` 0.2.1) for an in-browser Lightning wallet on Bitcoin signet
- `@solana/web3.js` for SOL tips from a Solana sign-in
- Design tokens in `docs/design-system.md`

Dev server contract is `0.0.0.0:8080`.

## Routes

| Path | Role |
|---|---|
| `/` | Redirects to `/feed` |
| `/feed` | Public activity: rankings, notes, guides, clips, sounds, jobs, song of the day |
| `/jobs` | Job board. Guests can read. Posting, accepting, and messaging require sign-in |
| `/browse` | Plugin catalog (nav label: Plugins) |
| `/plugins` | The signed-in user's own plugin list |
| `/plugin/$pluginId` | One plugin: notes, guides, clips, sounds |
| `/leaderboard` | Top 10 by gas received. Week, month, all time |
| `/early` | First 10 accounts by `joinedAt` |
| `/about` | Community copy |
| `/friends`, `/streaks`, `/profile/$userId` | Account pages. Linked from the profile menu and from each other |
| `/receive-tips` | Standalone wallet page. Profile setup no longer navigates here |
| `/sign-in` | Discord, magic link, Ethereum, or Solana |

Desktop and mobile both render the same six nav items: Job Board, Feed, Plugins, Top Contributors, Early Adopters, About. There is no hamburger. The avatar menu is My Profile, My Plugins, My Friends, My Streak.

Names on friends, song-of-the-day posts, and job cards link to `/profile/$userId`. Sample jobs whose `posterId` is `me` or `guest` do not.

## Auth and profiles

Sign-in is Supabase. Discord and Solana are OAuth / Web3 signatures. Email is a magic link. There is no local test user.

The current session identity is resolved in `src/lib/account-name.ts` from the access token `amr` claim, so an older linked login does not rename the account.

`profiles.bio` is overloaded with machine marks, parsed in `src/lib/remote.ts`:

- `[joined:<ms>]` — first sign-in. The table has no `created_at`.
- `[wave:<address>]` and `[waveoff]` — Wavelength receive address and whether it is shown.
- `[pays:<base64url>]` — payout book from `src/lib/payouts.ts`. JSON is `{ p, m }`, methods capped at 6.

`profiles.solana_address` is written only from a successful Solana Web3 sign-in.

## Job board

State is Zustand persist key `plugin-party-jobs-v2`. Audio attachments are not in localStorage. The persist `partialize` strips `src`, and the bytes live in IndexedDB (`plugin-party-job-audio`), keyed by message id. The file cap is 30 MB.

A bounty is stored in sats. The UI can be entered in sats or dollars (`BTC_USD` in `src/lib/job-board.ts`). Dollars mode does not show a hover conversion. Sats mode renders a static explanation under the field.

Posting or accepting awards 5 gas via a note-vote whose `postId` is `jobpost:<id>` or `jobaccept:<id>` (`JOB_GAS_POINTS` in `src/lib/social.ts`). That avoids a schema change for a new post kind. The same prefixes count a streak day.

Guests can open the board and a job. The username field is gone. The signed-in username is the actor.

## Song of the day

`src/lib/song-day.ts`. Once per local day. 5 gas (`sotd:<id>`) and a streak day.

Two inputs:

- A link. `prepareSongLink` accepts SoundCloud, Bandcamp, and Audius only. Spotify, YouTube, Deezer, and Apple are recognized and rejected with `SONG_LINK_UNSUPPORTED`. Audius is resolved through `discoveryprovider.audius.co` to an embed id. Albums are rejected.
- An upload, max `SONG_MAX_BYTES` (42 MB), stored in the `sounds` bucket and streamed with an `<audio>` element.

Songs are stored as notes on a sentinel plugin id `song-of-the-day`, body `encodeSong()` (`{ sotd: 1, ... }`). The feed filters those notes out of the normal note list and renders `SongDayPost`.

## Tipping

Tips are not job bounties. The app never custodians funds.

**Bitcoin.** `WaveSetup` (`src/components/wave-setup.tsx`) creates or unlocks a Wavelength wallet in the browser. The seed is shown once and is not sent to the server. On the profile, **Setup Wallet** opens that form in place. If `window.crossOriginIsolated` is false, the profile reloads once with `?wallet=1`.

The wallet needs `SharedArrayBuffer`, so COOP `same-origin` and COEP `credentialless` are set only for:

- `/receive-tips`
- a profile document whose query is `wallet=1`
- `/wavewalletdk/` assets

See `vite.config.ts` (`waveIsolationPlugin`) and `server/middleware/wave-isolation.ts`. The rest of the app stays unisolated so SoundCloud, Bandcamp, and Audius iframes are not blocked. While the document is isolated, nav links are full `<a>` loads so the next page drops the headers.

The runtime is not in git. `scripts/fetch-wave-assets.mjs` downloads the Wavelength v0.2.1 wasm release into `public/wavewalletdk/v0.2.1/` and copies `wavewalletdk-worker.js` from `@lightninglabs/wavelength-web`. `npm run dev` and `npm run build` call it. `WAVE_FORCE=1` re-downloads. `.gitignore` ignores `public/wavewalletdk/`.

**Other methods.** Venmo, Cash App, and a free-form link, handle, or address. The preferred id is `preferredPayout` (`bitcoin` or a method id). `payTargets()` turns that into the QR (`qrcode`) plus a short list of the rest. The tip dialog links to My profile when the poster has nothing set up.

**Solana.** A Solana section is rendered only when the profile has a Solana address from a Solana sign-in. The owner sees it only on a Solana session. The address is also a `payTargets` entry (`id: "solana"`) so the tip dialog can show it. Sending uses Phantom via `sendSolanaTip` in `src/lib/solana.ts`.

## Points, streaks, boards

Gas is a vote row. Kind weights: note, clip, sound, and ranking are 1. A guide is 3. Jobs and song of the day are 5, matched by `postId` prefix in `gasPointsForVote`, not by `kind`. Super fire is a separate prefix (`super:`, `supercast:`).

`leaderboard()` returns 10 rows. Early adopters are the first 10 non-guest users with `joinedAt`, ascending.

A streak day is one calendar day with any of: post, accept, or complete a job; song of the day; rank; note; guide; clip; sound. `behindTheScenes` hides the user from boards and hides points on the profile. They can still post and vote.

## Running it

```bash
npm install
npm run dev
```

`dev` fetches the Wavelength runtime, then starts Vite on port 8080. Sign-in needs a configured Supabase project. Uploads need the `sounds` and `clips` buckets.

```bash
npm run wave:fetch
npm run typecheck
npm test
```

`src/lib/song-day.test.ts` covers the embed allow-list. Auth invariants are `npm run check:auth`.

## What is in place

Job board with threaded audio, public feed, friends, song of the day, 96-plugin catalog (images in `public/plugins/`), notes, guides, clips, sounds, pairwise rankings, Discord / email / Ethereum / Solana sign-in, gas, super fire, streaks, top 10 and first 10 boards, and non-custodial tips (Wavelength signet, Solana, or a listed link).

The feed is public during the pilot. Two accounts can share a display name. The feed disambiguates with a short id. A later switch can limit the signed-in feed to friends and leave the public stream for guests.
