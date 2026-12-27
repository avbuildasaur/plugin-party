# Plugin Party

**Live:** [https://pluginparty.grok.me/](https://pluginparty.grok.me/)

**A musician's marketplace.**

Plugin Party is where a producer hands one specific piece of a song to someone who can finish it, and where people find tools through producers they already trust. A mix, a master, vocals, instrumentation, a beat, a melody, or any other pass. One job, one bounty, then it's done.

The bounty is a fixed amount of bitcoin, paid straight to the person who did the work. A Lightning address works. Plugin Party never holds the money. Tips use the same idea: a wallet in the browser, built with the [Wavelength SDK](https://wavelength.lightning.engineering/introduction/what-is-wavelength-sdk/), so the keys stay on the producer's device.

The rest of the app is the network around that work. Browse the catalog, follow plugins, read notes and guides from other producers, and gas up the contributions that helped you.

## How it works

1. **Post or take a job** — One pass on a song. Message the poster, or take it immediately if your username is on their list. They accept or decline. No application form.
2. **Settle the bounty** — A fixed amount, shown as sats and dollars. Pay it in bitcoin, over Lightning if that's the address they gave you. It goes to them, not through Plugin Party.
3. **Browse the catalog** — EQ, compressor, reverb, delay, saturation, limiter, and utility. No account required.
4. **Follow plugins** — Watch tools you’re curious about.
5. **Contribute** — Leave a note, write a short guide, upload a clip, or share a sound tagged to the plugins you used.
6. **Gas it up** — Flame the notes, guides, clips, and sounds that were useful. You can’t gas up your own. Posting or accepting a job is worth 5 points.
7. **Watch the feed** — Rankings, notes, guides, clips, sounds, and job posts. Same list signed in or not.
8. **Tip a creator** — If they turned tipping on, send bitcoin from a note, guide, clip, or sound. The wallet is the Wavelength SDK, on Lightning's signet.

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
- Post or take a one-time job: a mix, a master, vocals, instrumentation, a beat, a melody, or any other piece of the production. Attach a sound in the thread if they need to hear the loop.
- Turn on tipping from your profile and tip other producers in bitcoin over Lightning. The in-browser wallet is the Wavelength SDK.

## Tipping with bitcoin

Tipping is separate from a job bounty. It uses the [Wavelength SDK](https://wavelength.lightning.engineering/introduction/what-is-wavelength-sdk/) so a producer can receive bitcoin over Lightning without Plugin Party holding the keys.

On your profile, the Tips section explains the wallet and has **Receive tips**. That opens setup on the same page: choose a password, then write down the seed. The seed stays on this device. Plugin Party never stores it and cannot recover it. After setup, your profile shows a QR code and address. **Disable tipping** hides the QR without deleting the wallet. Turn it back on and the same wallet is used again.

Every note, guide, clip, and sound has a **Tip** button in the bottom-right of the card. If tipping is on, the dialog shows that producer’s QR and address: scan it with a bitcoin wallet, or copy the address. The payment goes straight to them. If tipping is off, the dialog says this creator has not enabled tipping, and that it can be turned on from the My profile page.

The wallet runs in the browser on Bitcoin signet (Wavelength’s test network), not mainnet. The runtime is the Wavelength worker and wasm served from `/wavewalletdk/v0.2.1/`. The compressed wasm is in the repo. The uncompressed fallback is too large for GitHub and is generated locally only if the compressed file fails to load.

## A musician's marketplace

For a quick turnaround on something specific. Hand off a piece of your project to an expert in your circle to get help on critical components of your song.

A post is one job and a fixed bounty, shown as sats next to the dollar amount. Mixing, mastering, vocals, instrumentation, beatmaking, a melody, or any other piece of the song. Open a card to message the poster. There is no formal application. Send a note, or attach a sound so they can hear the loop. They accept or decline. Usernames on that job’s auto-accept list can take it immediately.

The bounty is bitcoin. A Lightning address is enough. The person who did the work puts it on the job, and the poster pays them directly. Plugin Party never holds it. Tips, when a producer wants a standing wallet, use the Wavelength SDK in the browser.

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
- Wavelength (`@lightninglabs/wavelength-web` and `@lightninglabs/wavelength-react`) for in-browser bitcoin wallets on Lightning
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

Plugin Party is a musician's marketplace that started as a ranking tool. The live app is where a producer hands off one piece of a song, pays a fixed bitcoin bounty over Lightning, and finds tools through the people they already trust. Tips use a Wavelength wallet on signet. The keys never sit on a Plugin Party server.

In place now: a musician's marketplace for one-time production passes, a 96-plugin catalog, a public feed, Discord / email / wallet sign-in, a first step after a new sign-in (pick the plugins you already use, leave a note), notes, guides, clips, and sounds, gas points, super fire, personal rankings, streaks, a Top Contributors board, and bitcoin tipping through Lightning with a Wavelength wallet on signet. Sign-in writes to the real account. There is no local test login.

The feed is public while the pilot is small. Guests and signed-in producers see the same rankings, notes, guides, clips, and sounds. Two people with the same username stay two accounts; the feed tells them apart by id, not by name. When there are enough producers, switch the signed-in feed back to friends only and leave the public stream for guests.

Next:

- Friends-only feed once the network is big enough to fill it.
- Richer curator signals from friends and match scores.
- Better shared listening around sounds and clips.
- More ways to surface useful notes and guides without burying the personal board.

---

Made for producers who want a specific pass done, and better tools from people they trust. Start on the job board, or open a plugin and see what other producers left there.
