import { createFileRoute, Link } from "@tanstack/react-router";
import { Shell } from "@/components/shell";
import { PrimaryButton } from "@/components/ui";
import { useSupabaseAuth } from "@/lib/supabase-auth";

export const Route = createFileRoute("/about")({
  component: AboutPage,
});

function AboutPage() {
  const { user: account, loading } = useSupabaseAuth();
  const signedIn = !loading && Boolean(account);

  return (
    <Shell>
      <article className="mx-auto max-w-2xl">
        <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted">About</p>
        <h1 className="font-display text-4xl font-bold tracking-tight sm:text-5xl">
          Discover plugins through people you trust
        </h1>
        <p className="mt-4 text-base leading-relaxed text-muted">
          Plugin Party is for producers and engineers who find tools through friends, sessions, and
          shared taste — not through ad-driven marketplaces. Browse the catalog, learn from notes and
          guides, hear how a plugin actually sounds, and leave what you know for the next person.
        </p>

        <section className="mt-10">
          <h2 className="font-display text-2xl font-bold">Discover while you pass on knowledge</h2>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            The loop is two-way. You follow plugins your friends care about, read short takes and longer
            guides, and gas up the contributions that helped you. When you rank a plugin, post a note,
            publish a guide, or upload a clip or sound, you leave a trail others can use — and you keep
            a streak for showing up.
          </p>
        </section>

        <section className="mt-10">
          <h2 className="font-display text-2xl font-bold">Points (gas)</h2>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            Gas is how the community marks helpful contributions. Anyone signed in can gas up someone
            else&apos;s note, guide, clip, or sound. You can&apos;t gas up your own posts from the flame
            button — posting still counts toward your score because sharing it is the first gas.
          </p>
          <ul className="mt-4 space-y-2 text-sm leading-relaxed text-muted">
            <li>
              <span className="font-semibold text-fg">Notes, clips, and sounds</span> — 1 point each
              (including the point you earn for posting).
            </li>
            <li>
              <span className="font-semibold text-fg">Guides</span> — 3 points each. Longer write-ups
              that teach how you actually use a tool are worth more.
            </li>
            <li>
              <span className="font-semibold text-fg">Ranking a plugin</span> — 1 point. Head-to-head
              comparisons place a plugin in your personal board for that category.
            </li>
          </ul>
        </section>

        <section className="mt-10">
          <h2 className="font-display text-2xl font-bold">Rankings</h2>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            Your board is personal and per category (EQ, compressor, reverb, and so on). A short series
            of &ldquo;which is better?&rdquo; questions seats a plugin in your ordered list. Strength
            shows as fire. Your EQ list never mixes with your reverb list. Rankings feed discovery for
            friends who share taste with you.
          </p>
        </section>

        <section className="mt-10">
          <h2 className="font-display text-2xl font-bold">Contribution scores &amp; Top Contributors</h2>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            The Top Contributors board ranks producers by gas points received — week, month, or all
            time. It surfaces people who leave useful notes, guides, clips, sounds, and rankings.
            Profiles show your gas total unless you choose to stay behind the scenes, which hides points
            from your profile and keeps you off public boards while you still contribute.
          </p>
        </section>

        <section className="mt-10">
          <h2 className="font-display text-2xl font-bold">Streaks</h2>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            A day counts toward your streak when you rank a new plugin, post a note, publish a guide, or
            upload a clip or sound. Doing more than one of those on the same day still counts as one day.
            Streaks reward showing up so useful activity doesn&apos;t fade after a single post.
          </p>
        </section>

        <section className="mt-10 border-t-2 border-line pt-8">
          <p className="text-sm text-muted">
            Start on Browse, open a plugin, and see what other producers left there. Sign in with Discord,
            email, or a wallet when you&apos;re ready to contribute.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link to="/browse">
              <PrimaryButton type="button">Browse plugins</PrimaryButton>
            </Link>
            {!signedIn ? (
              <Link
                to="/sign-in"
                className="inline-flex h-11 items-center border-2 border-line bg-surface px-4 text-sm font-bold text-fg"
              >
                Sign in
              </Link>
            ) : null}
          </div>
        </section>
      </article>
    </Shell>
  );
}
