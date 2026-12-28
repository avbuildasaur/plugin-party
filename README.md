# Plugin Party

**Live:** [https://pluginparty.grok.me/](https://pluginparty.grok.me/)

**The Producer's Town Hall.**

A gathering place for producers, beatmakers, engineers, and curators to earn, learn, and discover while contributing to the growth of their peers.

The job board is the town hall's marketplace. One piece of a song, a fixed bounty, paid straight to the person who did the work. A mix, a master, vocals, a beat, a melody, or any other pass. Plugin Party never holds the money.

The feed is the room. Stand in the center and people-watch until you see or hear something intriguing. Plugins, process, what people are listening to, and how they show up. Notes, guides, clips, sounds, rankings, and a song of the day all land there.

Tips are separate from a bounty. Every account can open a bitcoin wallet in the browser, or list another way to get paid.

## How it works

A new visit opens the feed. No account yet. The feed, the job board, and the plugin catalog can all be read without signing in.

Sign in when you want to post, take a job, or gas something up. Discord, an email magic link, or a Solana wallet. None of them ask for a password. If you don't have a username yet, you pick one before anything else. That name is your profile.

Sign in from a page and you come back to that page. A first sign-in with nowhere to return to opens Start. Pick plugins you already use, then you can leave a short note on one. Both steps can be skipped. The first plugin in a category lands at #1. Another in that same category waits until you rank it.

The job board lists open jobs only. Auto-accept shows the open jobs that list your username. Those you can take immediately. Every other job starts with a message. The poster accepts or declines. There is no application form. A job can include a sound so people can hear the part: a SoundCloud, Bandcamp, or Audius link, or an upload up to 42 MB. A screenshot is optional.

Song of the day is once a day, from the feed. Same three links, or an upload up to 42 MB. It lands on the feed and counts toward a streak.

Tips are separate from a bounty. On your profile, set up the bitcoin wallet, or list Venmo, Cash App, or any other link. Sign in with Solana and that wallet is listed too. The method you put first is the QR people see.

Gas marks the work. A job or a song of the day is 5 points. A guide is 3. A note, clip, sound, or ranking is 1. You can't gas up your own post from the flame. Top Contributors is the top 10. Early Adopters is the first 10 accounts. A streak day is any day you post a job, take one, finish one, share a song, or post on a plugin.

## Job board

The town hall's marketplace. For a quick turnaround on something specific. Hand off a piece of your project to an expert in your circle to get help on critical components of your song.

Open a card to message the poster. Attach a sound if they need to hear the loop. A screenshot is optional. Usernames on that job's auto-accept list can take it immediately.

![A fixed bounty for specific help on a song.](public/job-board.jpg)

## Feed

Stand in the center of the town hall and people-watch until you see or hear something intriguing.

## Tips

On your profile, **Setup Wallet** opens the bitcoin wallet in place. You pick a password and write down the seed. It is shown once. Plugin Party never stores the seed, never holds the keys, and cannot recover the wallet. People who tip you see a QR and the address.

Skip the wallet if you'd rather use something else. The same section takes Venmo, Cash App, or any other link, handle, or address. Sign in with Solana and that wallet is listed too.

## For builders

React, TypeScript, Vite, Tailwind, TanStack Router and Start, Zustand, Supabase. Port `8080`.

`/` redirects to `/feed`. Nav is Job Board, Feed, Plugins (`/browse`), Top Contributors, Early Adopters, About. The avatar menu is My Profile, My Plugins, My Friends, My Streak. No hamburger. Guests can read the job board. Posting, accepting, and messaging ask for sign-in.

Profile `bio` also stores `[joined:]`, `[wave:]`, `[waveoff]`, and `[pays:]` (`src/lib/payouts.ts`). Songs are notes on the sentinel plugin `song-of-the-day`. Job and song gas use vote prefixes `jobpost:`, `jobaccept:`, and `sotd:` so the schema stays put. Job chat audio is IndexedDB, 30 MB cap.

### Wavelength

Tips in bitcoin use the [Wavelength SDK](https://wavelength.lightning.engineering/introduction/what-is-wavelength-sdk/) (`@lightninglabs/wavelength-web`, `@lightninglabs/wavelength-react`, `@lightninglabs/wavelength-core`, all 0.2.1). The wallet is created in the browser. The server only stores the receive address.

`src/components/wave-setup.tsx` builds one engine with `createWebWalletEngine` and `defaultConfig("signet")`, then `autoStart: true`. `WavelengthProvider` wraps the form. `useWalletCreate` makes the wallet from a password and returns the seed once. `useWalletUnlock` opens a wallet already on this browser. `useWalletDeposit` returns the address that gets saved.

That address is written into the profile bio as `[wave:<address>]` by `saveWaveTip`. Turning bitcoin off writes `[waveoff]`. The address is hidden. The wallet is not deleted. Keys and the seed never go to Supabase.

The engine needs `SharedArrayBuffer`, so the document has to be cross-origin isolated. COOP `same-origin` and COEP `credentialless` are set only for `/receive-tips`, a profile loaded with `?wallet=1`, and `/wavewalletdk/` (`vite.config.ts`, `server/middleware/wave-isolation.ts`). The rest of the app stays open so SoundCloud, Bandcamp, and Audius embeds are not blocked. **Setup Wallet** reloads the profile once with `?wallet=1` when isolation is off, then renders the form under the button. Closing it loads the profile again without that query. While the page is isolated, nav links are full page loads so the next page drops the headers.

The wasm runtime is not in git. The uncompressed build is about 128 MB, over GitHub's file limit. `scripts/fetch-wave-assets.mjs` downloads [Wavelength v0.2.1](https://github.com/lightninglabs/wavelength/releases/download/v0.2.1/Wavewalletdk.wasm.tar.gz) into `public/wavewalletdk/v0.2.1/` and copies `wavewalletdk-worker.js` out of the npm package. `npm run dev` and `npm run build` run that script. `npm run wave:fetch` runs it alone. `WAVE_FORCE=1` re-downloads. The worker loads `wavewalletdk.wasm.gz` from that folder. This is Bitcoin signet, Wavelength's test network, not mainnet.

```bash
npm install
npm run dev
```

`npm run typecheck` and `npm test`. Sign-in needs Supabase. There is no local test user.
