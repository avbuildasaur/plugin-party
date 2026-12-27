# Plugin Party

**Live:** [https://pluginparty.grok.me/](https://pluginparty.grok.me/)

**Discover plugins through your producer network.**

Plugin Party is a place for producers and audio engineers to find tools through people they know. Hear what friends are making, keep up with the plugins they use, and learn how those tools actually sound in real sessions.

The main loop is discovery: browse the catalog, follow plugins, read notes and guides from other producers, and gas up the contributions that helped you. Contributions and streaks keep that helpful activity going.

## How it works

1. **Browse the catalog** — EQ, compressor, reverb, delay, saturation, limiter, and utility. No account required.
2. **Follow plugins** — Watch tools you’re curious about.
3. **Contribute** — Leave a note, write a short guide, upload a clip, or share a sound tagged to the plugins you used.
4. **Gas it up** — Flame the notes, guides, clips, and sounds that were useful. You can’t gas up your own.
5. **Contribute and keep a streak** — Rank a plugin, leave a note, or post a clip. Contributions and streaks make useful participation visible and worth repeating.
6. **Watch the feed** — A public stream of rankings, notes, guides, clips, and sounds. Same list signed in or not.
7. **Tip a creator** — If they turned on tipping, send bitcoin straight to their wallet from a note, guide, clip, or sound.

## What you can do right now

- Browse plugins and contributor ranks as a guest.
- Sign in with Discord, a magic link, or a wallet (Ethereum or Solana).
- Follow plugins so new sounds and posts around them show up for you.
- Write notes and guides on a plugin page.
- Upload clips and sounds, and tag the plugins you used.
- Gas up useful contributions. The flame count is public.
- Rank plugins with pairwise comparisons and keep a personal board.
- See top contributors for the week, month, or all time.
- Check the feed for rankings, notes, guides, clips, and sounds from every producer.
- Turn on tipping from your profile and tip other producers in bitcoin.
- Post or take a one-time job: a mix, a master, vocals, instrumentation, a beat, a melody, or any other piece of the production.

## Tipping with bitcoin

Tipping uses the [Wavelength SDK](https://wavelength.lightning.engineering/introduction/what-is-wavelength-sdk/) so a producer can receive bitcoin without Plugin Party holding the keys.

On your profile, the Tips section explains the wallet and has **Receive tips**. That opens setup on the same page: choose a password, then write down the seed. The seed stays on this device. Plugin Party never stores it and cannot recover it. After setup, your profile shows a QR code and address. **Disable tipping** hides the QR without deleting the wallet. Turn it back on and the same wallet is used again.

Every note, guide, clip, and sound has a **Tip** button in the bottom-right of the card. If tipping is on, the dialog shows that producer’s QR and address: scan it with a bitcoin wallet, or copy the address. The payment goes straight to them. If tipping is off, the dialog says this creator has not enabled tipping, and that it can be turned on from the My profile page.

The wallet runs in the browser on Bitcoin signet (Wavelength’s test network), not mainnet. The runtime is the Wavelength worker and wasm served from `/wavewalletdk/v0.2.1/`. The compressed wasm is in the repo. The uncompressed fallback is too large for GitHub and is generated locally only if the compressed file fails to load.

## Job board

For a quick turnaround on something specific. Hand off a piece of your project to an expert in your circle to get help on critical components of your song.

A post is one job and a fixed bounty, shown as sats next to the dollar amount. Mixing, mastering, vocals, instrumentation, beatmaking, a melody, or any other piece of the song. Open a card to message the poster. There is no formal application. They accept or decline. Usernames on that job’s auto-accept list can take it immediately. The bounty goes straight to the person who did the work. Plugin Party never holds it.

A screenshot is optional. It is not required to post, and it is recommended — a picture of the loop or the session gets more eyes on the job.

![A fixed bounty for specific help on a song. 50,000 sats / $24.65. Skip the red tape.](public/job-board.jpg)

## Gassing-up contributions

Plugin pages collect what people know about a tool:

- **Notes** — short takes.
- **Guides** — a title and a bit more detail.
- **Clips** — a short example of the plugin in use.
- **Sounds** — audio tagged to one or more plugins.

Anyone signed in can gas up someone else's contribution. Notes, clips, and sounds are worth 1 point; guides are worth 3. A post starts with that base score, because posting it counts as gassing up your own. Ranking a plugin also counts as 1 point. The Top Contributors page lists the top 20 producers by points received, with week, month, and all-time views.

You can stay behind the scenes. That keeps gas points off your profile and leaves you off the contributor and streak boards. You can still rank, post, and gas up other people.

## Contributions and Streaks

Contributions and streaks are ways to keep useful participation going, not just a private scoreboard.

Comparing plugins head-to-head gives the community a clearer signal of what people actually reach for. A ranking is a contribution: it is worth 1 gas point. Streaks reward showing up and leaving notes, guides, clips, and rankings over time. Both make helpful participation visible.

- A short series of “which is better?” questions places a plugin in your ordered list for that category.
- Strength shows as 1–5 fire emojis.
- Rankings stay per category. Your EQ list doesn’t touch your reverb list.
- Streaks track consistent ranking and contributing so useful activity doesn’t fade after one post.
- Profiles show how gassed up a producer is, unless they chose to stay behind the scenes.

## Categories

- EQ
- Compressor
- Reverb
- Delay
- Saturation
- Limiter
- Utility

Every plugin has a maker, price type (free / paid / free tier), DAW compatibility, a short note on what it’s good at, and a link to the maker’s page when we have one.

## Tech (for the curious)

- React + TypeScript + TanStack Router
- Zustand for local ranking, posts, and votes
- Supabase for auth, database, and audio storage
- Wavelength (`@lightninglabs/wavelength-web` and `@lightninglabs/wavelength-react`) for in-browser bitcoin tipping
- Tailwind for the UI
- Design tokens and rules in `docs/design-system.md`.

Built for people who spend more time in a DAW than in a terminal.

## Running it locally

```bash
npm install
npm run dev
```

Open the URL Vite prints (usually `http://localhost:8080`).

You’ll need a Supabase project configured for auth and the sounds bucket if you want uploads. Sign in with Discord, a magic link, or a wallet so activity lands on the real account.

## Where we’re headed

Plugin Party started as a ranking tool. The live app is a place where producers find tools through the people and the music they already trust.

In place now: a 96-plugin catalog, a public feed, Discord / email / wallet sign-in, a first step after a new sign-in (pick the plugins you already use, leave a note), notes, guides, clips, and sounds, gas points, super fire, personal rankings, streaks, a Top Contributors board, a job board for one-time production passes, and bitcoin tipping through a Wavelength wallet on signet. Sign-in writes to the real account. There is no local test login.

The feed is public while the pilot is small. Guests and signed-in producers see the same rankings, notes, guides, clips, and sounds. Two people with the same username stay two accounts; the feed tells them apart by id, not by name. When there are enough producers, switch the signed-in feed back to friends only and leave the public stream for guests.

Next:

- Friends-only feed once the network is big enough to fill it.
- Richer curator signals from friends and match scores.
- Better shared listening around sounds and clips.
- More ways to surface useful notes and guides without burying the personal board.

---

Made for producers who want better tools from people they trust. Start on Browse, open a plugin, and see what other producers left there.
