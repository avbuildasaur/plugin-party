# Plugin Party

**Live prototype:** [https://pluginparty.grok.me/](https://pluginparty.grok.me/)

**Discover and rank your favorite audio plugins with your producer friends.**

Plugin Party is a collaborative web app where music producers rank audio plugins by category using pairwise comparisons — the same idea as [Beli](https://beliapp.com) for restaurants, applied to plugins.

Instead of assigning a star rating out of nowhere, you compare plugins head-to-head. The app turns those comparisons into a personal ranking for each category and lets you see how your taste lines up with friends.

## Why comparative ranking?

People are bad at inventing absolute numbers ("this compressor is a 7.4") but good at saying which of two options they prefer. Plugin Party uses that:

1. Add a plugin (or pick one from the catalog).
2. Answer a few "Which is better?" questions against plugins you already ranked in that category.
3. The new plugin is inserted into your ordered list.
4. You see a clean ranking (and, in the current prototype, a visual fire-emoji strength indicator).

Rankings are **per category** and **per user**. Your EQ list is independent of your reverb list.

## Categories

Seven fixed categories, each with its own ranking:

- EQ
- Compressor
- Reverb
- Delay
- Saturation
- Limiter
- Utility

Plugins are tagged with maker, price type (free / paid / free tier), and DAW compatibility.

## Current status

This is a **Phase 1 prototype** focused on a fully usable ranking loop with four hardcoded demo users:

- Dave
- Sarah
- Mike
- Alex

You can switch between them in the UI to simulate different producers and see how rankings and the activity feed differ.

**What’s implemented:**
- Category tabs and ranked lists
- Add-plugin + simplified pairwise comparison flow
- Per-user rankings persisted in the browser (Zustand + localStorage)
- Activity feed of recent rankings
- Seed catalog of real plugins (FabFilter, Valhalla, Tokyo Dawn Records, etc.)

**Not in this version yet:**
- Real accounts / authentication (scaffolding exists but is not the primary path)
- Live multiplayer or shared cloud database
- Full binary-insertion ranking with minimal comparisons (current flow is intentionally simplified so the prototype is testable)
- Payments, audio upload, mobile apps, or admin tools

## How the ranking works (prototype)

Each ranking stores:
- A score derived from the comparisons you’ve done
- An audit trail of which plugins you compared against and whether you preferred the new one

The UI currently shows relative strength with **1–5 fire emojis** that fill and turn redder as the plugin ranks higher. The underlying number is still being refined — the goal is meaningful orderings with few comparisons, not a perfect absolute scale on day one.

## Running it locally

```bash
npm install
npm run dev
```

Then open the URL printed by Vite (usually `http://localhost:8080`).

The demo users and their rankings live in the browser. Clearing site data resets everything.

## Project shape

- `src/store.ts` — Zustand store, seed data, ranking actions
- `src/App.tsx` — main UI (user switcher, categories, ranking flow, feed)
- `src/components/` — UI pieces added during visual iteration
- `src/lib/` — supporting modules (auth scaffolding, multiplayer experiments, etc.)

## Design notes

Dark theme, modern and bold. Dark blue/black background, accent green (`#4ade80`), and slightly rounded “jagged” edges. The fire-emoji rating is the current visual language for strength.

## Roadmap (short)

1. Tighten the ranking algorithm so a small number of comparisons produces a stable, meaningful order (binary insertion + position-based 0–10 or fire scale, closer to Beli’s approach).
2. Move from localStorage + demo users to real accounts.
3. Add friends, match scores, and a shared feed backed by a real backend.
4. Polish the catalog and discovery side.

---

Built as a rapid prototype to test the core loop before refining the ranking math. If you’re looking at the code, start with `src/store.ts` and `src/App.tsx`.
