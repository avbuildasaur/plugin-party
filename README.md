# Plugin Party

**Live:** [https://pluginparty.grok.me/](https://pluginparty.grok.me/)

**The Producer's Town Hall.**

A gathering place for producers, beatmakers, engineers, and curators to earn, learn, and discover while contributing to the growth of their peers.

The job board is the town hall's marketplace. One piece of a song, a fixed bounty, paid straight to the person who did the work. Plugin Party never holds it.

The feed is the room. Stand in the center and people-watch until you see or hear something intriguing. Plugins, process, what people are listening to, and how they show up.

Tips are separate from a bounty. Use the bitcoin wallet that comes with the account, or list another way to get paid.

## How it works

1. **Post or take a job.** Hand off one piece of a song. Message the poster, or take it if your name is on their list.
2. **The bounty.** A fixed amount, shown in sats and dollars. Paid directly. Plugin Party never holds it.
3. **Open the feed.** Jobs, plugins, songs, and the rest. Same list signed in or not.
4. **Share the game.** A note, a guide, a clip, a sound, or a ranking on the plugins you use.
5. **Song of the day.** Once a day. A SoundCloud, Bandcamp, or Audius link plays in the post, or upload a sound up to 42 MB.
6. **Get tipped.** The bitcoin wallet on your profile, a Solana address if you signed in with Solana, or a Venmo, Cash App, or any other link. The one you put first is the QR people see.
7. **Gas it up.** A job or a song of the day is 5 points. A guide is 3. A note, clip, sound, or ranking is 1. Top Contributors is the top 10. Early Adopters is the first 10 accounts.

## Job board

The town hall's marketplace. For a quick turnaround on something specific. Hand off a piece of your project to an expert in your circle to get help on critical components of your song.

![A fixed bounty for specific help on a song.](public/job-board.jpg)

## Feed

Stand in the center of the town hall and people-watch until you see or hear something intriguing.

## For builders

React, TypeScript, Vite, Tailwind, TanStack Router and Start, Zustand, Supabase. Port `8080`.

`/` redirects to `/feed`. Nav is Job Board, Feed, Plugins (`/browse`), Top Contributors, Early Adopters, About. The avatar menu is My Profile, My Plugins, My Friends, My Streak. No hamburger.

Profile `bio` also stores `[joined:]`, `[wave:]`, `[waveoff]`, and `[pays:]` (`src/lib/payouts.ts`). Songs are notes on the sentinel plugin `song-of-the-day`. Job and song gas use vote prefixes `jobpost:`, `jobaccept:`, and `sotd:` so the schema stays put. Job audio is IndexedDB, 30 MB cap.

The Wavelength wallet runs in the browser on Bitcoin signet. The seed never leaves the device. Setup opens on the profile. COOP and COEP are sent only for `/receive-tips`, a profile loaded with `?wallet=1`, and `/wavewalletdk/`. `npm run dev` and `npm run build` fetch that runtime with `scripts/fetch-wave-assets.mjs`. It is not committed.

```bash
npm install
npm run dev
```

`npm run typecheck` and `npm test`. Sign-in needs Supabase. There is no local test user.
