# Plugin Party

**Live:** [https://pluginparty.grok.me/](https://pluginparty.grok.me/)

**Discover new plugins with friends.**

Plugin Party is where producers and audio engineers rank the tools they actually use, hear what their friends are making, and find new plugins through people they trust.

Instead of star ratings or endless forum threads, you compare plugins head-to-head. The app builds a personal ranking in each category, then shows you how your taste lines up with the producers you know. Sounds you and your friends upload become a living catalog of what those plugins sound like in real sessions.

## How it works

1. **Pick a category** — EQ, compressor, reverb, delay, saturation, limiter, or utility.
2. **Rank by comparison** — Answer a few “which is better?” questions. The plugin lands in your ordered list.
3. **See your board** — Clean rankings, fire-emoji strength, and community context.
4. **Follow plugins** — Keep an eye on tools you’re curious about.
5. **Upload sounds** — Tag the plugins you used and share what they actually sound like.
6. **Watch the feed** — New rankings, friend uploads, and sounds that tag plugins you follow.

Rankings are per category and per person. Your EQ list doesn’t touch your reverb list.

## What you can do right now

- Sign in with a magic link or a wallet (Ethereum or Solana).
- Rank plugins across seven categories with pairwise comparisons.
- Add plugins to the catalog if they’re not already there.
- Upload audio and tag the plugins you used on a track or sketch.
- Follow plugins so you see when friends (or anyone) tag them in a new sound.
- Browse profiles, see what people are following, and check the shared feed.
- See match scores and how your rankings line up with friends.

The feed mixes ranking activity with sound activity: when a friend uploads something new, or when a plugin you follow gets tagged, it shows up.

## Categories

- EQ
- Compressor
- Reverb
- Delay
- Saturation
- Limiter
- Utility

Every plugin carries maker, price type (free / paid / free tier), DAW compatibility, a short note on what it’s good at, and a link to the maker’s page.

## Ranking

People are better at saying which of two compressors they prefer than at inventing a number out of thin air. Plugin Party uses that:

- A short series of head-to-head comparisons.
- The plugin is inserted into your ordered list for that category.
- You get a clear rank and a visual strength indicator (1–5 fire emojis).
- An audit trail of the comparisons that put it there.

The goal is a stable, meaningful order with as few questions as possible.

## Sounds and discovery

Sounds are public by default. Upload a clip, tag one or more plugins, and it becomes part of the conversation around those tools.

- Friends see your uploads in the feed.
- Anyone following a plugin sees when it’s tagged in a new sound.
- Profiles show what you’re following.
- The feed is the place where word-of-mouth happens — trusted people, real audio, specific tools.

Over time this becomes a discovery surface filtered by the producers you already know and trust, rather than by algorithms or ads.

## Tech (for the curious)

- React + TypeScript + TanStack Router
- Zustand for local ranking and social state
- Supabase for auth, database, and audio storage
- Tailwind for the UI

Dark theme, bold type, lime and tan accents. Built for people who spend more time in a DAW than in a terminal.

## Running it locally

```bash
npm install
npm run dev
```

Open the URL Vite prints (usually `http://localhost:8080`).

You’ll need a Supabase project configured for auth and the sounds bucket if you want uploads. Dev sign-in options are available for quick testing.

## Where we’re headed

Plugin Party started as a ranking tool. It’s growing into a place where producers find tools through the people and the music they already trust.

Next:

- Richer curator signals (match scores, “people you know who love this”).
- Better shared listening moments around sounds.
- Deeper social discovery without losing the personal ranking core.
- Mobile-friendly polish and more ways to surface what’s actually useful.

---

Made for producers who want better tools and fewer guesswork recommendations. Start with the board, rank a few plugins, follow one you’re curious about, and see what shows up.
