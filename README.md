# Plugin Party

**Live:** [https://pluginparty.grok.me/](https://pluginparty.grok.me/)

## The Producer's Town Hall

A gathering place for producers, beatmakers, engineers, and curators to earn, learn, and discover while contributing to the growth of their peers.

The picture is a town hall, not a feed product and not a bank. The square is the feed: plugins, process, what people are listening to, and how they show up. The board on the wall is the job board: one piece of a song, a fixed bounty, paid to the person who did the work. Plugin Party never holds the money. Tips are a third thing, separate from a bounty. Someone likes your taste or your fix, and they can show it without hiring you.

## The gap it is for

Producers already help each other. The help is stuck in Discord threads, DMs, and "send me the stems." A 4-bar vocal that needs the autotune fixed is a real job. It is not a contract, an invoice, or a bank transfer. The person who can do it is often in another country, and the amount is too small for the machinery built for studios.

Plugin Party is the room where that ask can sit in public. You can read the feed, the job board, and the plugin catalog without an account. When you want to post, take a job, or gas something up, you sign in and pick a username. That name is your profile.

A job has to say three things: the problem, the work, and what done looks like. Example: the autotune on four bars is off; here are the beat and the vocal, fix the key and the tone; send back a vocal that drops in place of that section. Open jobs are the only ones on the board. If your username is on a job's list, you can take it immediately. Otherwise you message, and the poster accepts or declines. There is no application form. A job can carry a sound, a SoundCloud, Bandcamp, or Audius link, or an upload up to 42 MB, plus an optional screenshot.

The rest of the hall is how people learn each other. Notes, guides, clips, and sounds on the plugins you use. A ranking. A song of the day, once, from those same three services or an upload. Gas marks the work: 5 for a job or a song of the day, 3 for a guide, 1 for a note, clip, sound, or ranking. You cannot gas your own post from the flame. Top Contributors is the top 10. Early Adopters is the first 10 accounts. A streak day is a day you post a job, take one, finish one, share a song, or post on a plugin.

That is the address to the gap. The ask is specific, the price is fixed, the payment does not route through Plugin Party, and the catalog of plugins is how you find who actually works the way you do.

![A fixed bounty for specific help on a song.](public/job-board.jpg)

## How it is built

The app was written with Cursor and Grok cloud agents, in this repo, against a running preview. The agents are the implementation loop: product decisions stay in the conversation, and the code, the copy, and the deployable app are edited in place. That is why a town-hall pass and a wallet pass can land in the same week without a separate engineering queue.

The client is React 19, TypeScript, and Vite, styled with Tailwind CSS 4. TanStack Router and TanStack Start own the routes. Zustand holds the session the screen is looking at. Lucide is the icon set. `qrcode` draws the tip code. None of these are there for a stack diagram. They are there so a dense, sharp interface can ship as a static app on port `8080` and still feel like one room.

### Sign-in

Three doors, all through Supabase Auth, none of them a password.

Discord is the default social door. Most of this community already lives there. On a phone, sign-in opens the Discord app when it is installed and uses the account already signed in. Scopes are `identify` and `email`.

A Solana wallet is the wallet a producer is most likely to already have. Sign-in is a message signature. No email, no new password, a small footprint, and the same address can receive SOL tips. That is the privacy-preserving door: you show a key, not a dossier.

An email magic link is the door for everyone else. It confirms a persistent pseudonymous identity without a password. You can leave and come back as the same person.

Supabase is the reason those three can share one account table. Discord is OAuth, the magic link is an email OTP, and the Solana wallet is `signInWithWeb3`. The same project stores the hall: profiles, the plugin catalog, rankings, notes, guides, clips, sounds, jobs, threads, and messages. Storage buckets hold uploaded sounds, clips, and catalog plugin images. Catalog art is served from those public Storage URLs; leftover `/plugins/*.jpg` values on plugin rows are rewritten at read time. To re-upload images, see `scripts/migrate-plugin-images.mjs`. The profile `bio` also carries the marks the client understands, `[joined:]`, `[wave:]`, `[waveoff]`, and `[pays:]`, so tips and payout links did not need a new table. Songs of the day are notes on a sentinel plugin. Job and song gas reuse the votes table with `jobpost:`, `jobaccept:`, and `sotd:` prefixes. Job-chat audio stays in IndexedDB, capped at 30 MB, because it is a file between two people, not a public post.

An Ethereum sign-in function exists in `src/lib/supabase-auth.ts` and is not on the sign-in screen yet. See below.

### Wavelength

Tips in bitcoin use the [Wavelength SDK](https://wavelength.lightning.engineering/introduction/what-is-wavelength-sdk/) from Lightning Labs (`@lightninglabs/wavelength-web`, `@lightninglabs/wavelength-react`, `@lightninglabs/wavelength-core`, all 0.2.1). The purpose is a place to hold borderless, permissionless tips with almost no setup. The producer does not open a channel, buy inbound liquidity, or run a node. The wallet is created in the browser. They pick a password, the seed is shown once, and they have to retype three of the words before an address is published. Plugin Party never stores the seed, never holds the keys, and cannot recover the wallet. The server stores only the receive address, as `[wave:<address>]` in the profile bio. Turning bitcoin off writes `[waveoff]`. The address hides. The wallet stays on the device.

`src/components/wave-setup.tsx` builds one engine with `createWebWalletEngine` and `defaultConfig("mainnet", { allowMainnet: true, dataDir: "plugin-party-mainnet", walletEsploraUrl })`, then `autoStart: true`. The Esplora host in the SDK preset only allows Lightning Labs' own terminal to call it from a browser, so the wallet would fail to start with `Failed to fetch`. `walletEsploraUrl` points at this app's `/api/esplora`, and that route forwards to the same host. The separate directory is deliberate. A practice wallet created on signet stays in the old directory and is not opened, so its password and its `tb1` address cannot move real bitcoin. `WavelengthProvider` wraps the form. `useWalletCreate` makes the wallet and returns the seed once. The producer has to retype three of those words, in position, before a receive address can be published. A checkbox alone is not enough. Closing the page before that check means the seed is gone. `useWalletRestore` brings a wallet back from those words with `recoverState: true`, and only when this browser does not already have one, so a restore cannot overwrite a live wallet. `useWalletUnlock` opens the wallet already stored here.

`useWalletDeposit` is called every time an address is published. A previously saved address is never reused. The result has to be a lowercase `bc1` address with a valid bech32 or bech32m checksum (`src/lib/bitcoin-address.ts`) and the running wallet has to report mainnet. Anything else is refused and is not written into the profile. The same check hides an old signet address from the tip popup, so nobody is shown a practice address after the network change.

The address from `deposit()` is a boarding address. It looks like a normal bitcoin address. The tipper sends on-chain bitcoin. They are not paying a Lightning invoice, and the send is not Lightning at the moment it is broadcast. The sender pays the miner fee. The Ark operator sweeps that output into a VTXO on the next round. That balance is what this wallet actually holds. Spending it as Lightning is an atomic swap from Ark to Lightning. Spending it as ordinary bitcoin again uses the same prepare-then-confirm path to an on-chain address, including a full withdrawal. The quote shows the amount, the fee, and where it is going. Nothing is broadcast until the producer confirms, and an expired quote is discarded. A unilateral exit is not in the product. It still works if the operator disappears, and it is slow and expensive enough that a button for it would be a way to lock funds by mistake. The address on the profile is not a balance another wallet can spend.

Lightning Labs' mainnet limits apply. One VTXO holds at most 50,000 sats, and one account holds at most 300,000. At about $48,700 per bitcoin, that is roughly $24 in one payment and $146 in the whole wallet. The receive screen, the tip popup, and the send form say so. A single payment above 50,000 sats is refused. A full withdrawal can be larger because it spends the set of notes the quote already selected. A send pays its own fee. Lightning is cheap relative to an on-chain transaction, and it is not free.

No live mainnet payment has been made from this app yet. The wallet is ready for a small personal test, not for other people. Write the seed down offline, send a few thousand sats in, confirm the balance, and withdraw them to a bitcoin wallet you already control. Until that deposit and that withdrawal both succeed, do not ask someone else to tip the address. The caps bound how much can sit there. They do not bring the coins back if the seed is lost, or if the way out fails.

The engine needs `SharedArrayBuffer`, so those pages are cross-origin isolated. COOP `same-origin` and COEP `credentialless` apply only to `/receive-tips`, a profile opened with `?wallet=1`, and `/wavewalletdk/`. The rest of the app stays open so SoundCloud, Bandcamp, and Audius embeds are not blocked. **Setup Wallet** reloads the profile once with `?wallet=1` when isolation is off, then draws the form under the button. While the page is isolated, nav links are full page loads so the next page drops the headers.

The wasm runtime is not in git. The uncompressed build is about 128 MB, over GitHub's file limit. `scripts/fetch-wave-assets.mjs` downloads [Wavelength v0.2.1](https://github.com/lightninglabs/wavelength/releases/download/v0.2.1/Wavewalletdk.wasm.tar.gz) into `public/wavewalletdk/v0.2.1/` and copies the worker out of the npm package. `npm run dev` and `npm run build` run that script.

Someone who does not want bitcoin lists Venmo, Cash App, or any other link. The method they put first is the QR. Sign in with Solana and that address is listed too. `@solana/web3.js` sends the SOL. The QR is the same component either way: scan it, or open the link.

## What has to happen next

**The Wavelength wallet works on desktop, not on mobile.** The browser wallet is the Wavelength SDK. It runs on desktop Chrome, Edge, Firefox, Brave, and Safari. It does not run on a phone or a tablet, and the page now says so instead of trying. Mobile is the next thing to build. That work should wait for an iOS app, not another pass at the mobile browser. The phone browser cannot keep the wallet's worker alive. A native client can.

**iOS app in the pipeline.** A React Native client that shares accounts, jobs, and the Wavelength wallet with the web app, so tips and bounties work with the phone in a pocket. That client is the mobile wallet. Until it ships, tips and bounties that need the Wavelength wallet stay on the desktop version of this webpage.

**Payment that settles when the work is done.** "Mark as sent" and "mark as received" are a handshake between friends. They will not hold up a stranger. Plugin Party should still not custody the bounty. That is the point of the hall. The assurance is a Lightning hold: the poster funds a payment that sits until they confirm the file matches the job's "done when," then it settles to the worker. If they never confirm, it expires back. The spec is already on the job. The missing piece is binding the money to that spec. More checkboxes will not do it.

**Put Ethereum on the sign-in screen.** `signInWithEthereum` is already implemented against Supabase Web3 and is not shown next to Discord, Solana, and email. Ship it. A lot of producers who never installed a Solana wallet do have an Ethereum wallet from sample packs and NFTs. Same idea as Solana: a signature, no password, no new identity. It is a door, not a strategy. Do it in the same breath as mainnet, not as a quarter of work.

## Run it

```bash
npm install
npm run dev
```

`npm run typecheck` and `npm test`. Sign-in needs Supabase. There is no local test user. `/` redirects to `/feed`. Nav is Job Board, Feed, Plugins (`/browse`), Top Contributors, Early Adopters, About. The avatar menu is My Profile, My Plugins, My Friends, My Streak.
