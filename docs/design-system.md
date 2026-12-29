# Plugin Party design system

Status: started. This is the contract for how the app looks and how new UI is built.

Plugin Party already had a kit: color and type tokens in `src/styles.css`, plus a handful of components in `src/components/ui.tsx`. A design system is that kit plus rules, a documented scale, and a place to see it. This file is the start of that.

The look does not change here. The tokens below name what the app already uses.

## Foundations

### Color

| Token | Value | Use |
| --- | --- | --- |
| `bg` | `#121722` | Page background |
| `surface` | `#1b2230` | Cards, panels, menus |
| `surface-2` | `#252d3e` | Nested fill, hover fill |
| `fg` | `#f4f1ea` | Primary text |
| `muted` | `#a7b0c2` | Secondary text, labels |
| `line` | `#46506a` | Borders |
| `lime` | `#8fd4c8` | Primary action, active state, wordmark accent |
| `ink` | `#12211f` | Text on lime |
| `tan` | `#d9c4a4` | Secondary emphasis, errors, paid |
| `violet` | `#b7a4d8` | Category and explanatory text |
| `hot` | `#c4b2e0` | Rare highlight |
| `hot-ink` | `#1c1430` | Text on hot |
| `indigo` | `#717dce` | Hover border, focus ring, active filter |

Do not add a new color for a one-off. If a screen needs a color that is not in this table, add the token here first.

Brand marks (Discord, Ethereum, Solana) keep their own colors. Those are logos, not UI chrome.

### Type

| Role | Family | Use |
| --- | --- | --- |
| Body | Outfit (`font-sans`) | Paragraphs, inputs, most UI |
| Display | Syne (`font-display`) | Page titles, plugin names in a duel |
| Edge | Barlow (`font-edge`) | Nav labels, category buttons |

Scale, already in the theme: `text-xs` through `text-5xl`. Page titles are `text-4xl` or `text-5xl`, display, bold. Section labels are `text-xs`, medium, uppercase, `tracking-[0.16em]`, muted.

### Shape and line

Radius is 0. Corners stay square. `shard` and `shard-sm` exist to keep that explicit.

Borders on cards, inputs, and buttons are `border-2` (`--border-width-strong`). Do not mix 1px and 2px on the same kind of control.

### Motion

`press` scales a control to 0.96 on press. Flame and count bumps are the only decorative motion, and they respect reduced motion. Do not add bounce, fade-in page transitions, or loading skeletons that animate for their own sake.

Focus is a 2px indigo outline with a 2px offset.

## Components

Live in `src/components/ui.tsx` unless noted.

| Component | Use |
| --- | --- |
| `PrimaryButton` | The one main action on a screen. Lime fill, ink text. |
| `GhostButton` | Secondary action. Surface fill, line border. |
| `TextInput` / `SelectInput` | Form fields. |
| `FieldLabel` | Label above a field. |
| `Pill` | Short status: category, price, DAW. |
| `PluginArt` | Plugin image, or a letter fallback. |
| `PluginMeta` | Category, price, and DAW pills. |
| `PluginBlurb` | Short researched note under a plugin. |
| `FireRating` / `ScoreMeter` | Strength from Elo. |
| `MakerLink` | Link to the maker page. |
| `CategoryButton` | Category filter. Skewed. |
| `Avatar` | Person mark. |
| `Shell` | App frame, nav, account menu. In `shell.tsx`. |
| `Upvote` | Gas control. In `upvote.tsx`. |

Patterns that are repeated but not yet components: page kicker (`text-xs uppercase tracking`), panel (`border-2 border-line bg-surface`), and the empty-state block. Next pass should make those components instead of copying the classes.

## Rules

- One primary button per view. Everything else is ghost or a text link.
- Lime means action or current. Tan means a secondary note or a problem. Indigo means hover or focus. Do not swap these.
- Cards are `border-2 border-line bg-surface`. Hover border is indigo.
- Page content sits in a max width: `max-w-2xl` or `max-w-3xl` for reading, `max-w-4xl` for a board. Do not invent a new width for one page.
- Guest and signed-in chrome share `Shell`. Do not build a second layout.
- Copy is short and plain. No marketing lines in the product UI.

## What is still missing

- Spacing is not a named scale yet. Screens use Tailwind defaults (`p-4`, `gap-3`, `mt-6`) without a written rule.
- No elevation tokens. The app is flat on purpose; if a layer needs to lift, it should be a token, not a one-off shadow.
- Components live in one file. That is fine at this size. Split when `ui.tsx` gets hard to scan.
- No governance beyond this file. No review checklist, no "who approves a new token."
- No Storybook, and no public style-guide page in the app. This file is the reference.
- Accessibility is partial: focus ring and reduced motion exist. Contrast and hit-target rules are not written.
- Dark only. There is no light theme, and there should not be one unless the product asks for it.

## Next

1. Turn the page kicker, panel, and empty state into components and use them on the next screen that needs them.
2. Write the spacing scale from what the screens already use, then stop using raw values that fall outside it.
3. Add a short accessibility section: minimum hit target 44px, contrast for `muted` on `bg`, and when a control needs a visible name.
4. Update this file when a token or component changes.
