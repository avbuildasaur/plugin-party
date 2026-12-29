import { createFileRoute, Link } from "@tanstack/react-router";
import { Shell } from "@/components/shell";
import { PrimaryButton } from "@/components/ui";
import { useSupabaseAuth } from "@/lib/supabase-auth";
import { rememberReturn } from "@/lib/return-to";

export const Route = createFileRoute("/about")({
  component: AboutPage,
});

function AboutPage() {
  const { user: account, loading } = useSupabaseAuth();
  const signedIn = !loading && Boolean(account);

  return (
    <Shell>
      <article className="mx-auto max-w-2xl">
        <h1 className="font-display text-4xl font-bold tracking-tight sm:text-5xl">
          The Producer's Town Hall
        </h1>
        <p className="mt-4 text-base leading-relaxed text-muted">
          A gathering place for producers, beatmakers, engineers, and curators to earn, learn, and discover while
          contributing to the growth of their peers.
        </p>

        <section className="mt-10">
          <h2 className="font-display text-2xl font-bold">Job Board</h2>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            The town hall's marketplace. For a quick turnaround on something specific. Hand off a piece of your project
            to an expert in your circle to get help on critical components of your song.
          </p>
          <img
            src="/job-board.jpg"
            alt="A fixed bounty of 50,000 sats / $24.65 for specific help on a song. Skip the red tape. No invoice. No bank. No bureaucracy."
            className="mt-5 w-full border-2 border-line"
          />
          <p className="mt-4">
            <Link to="/jobs" className="text-sm font-semibold text-lime">
              Open the job board
            </Link>
          </p>
        </section>

        <section className="mt-10">
          <h2 className="font-display text-2xl font-bold">Plugins</h2>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            The site is called Plugin Party because the tools you reach for are part of who you are as a producer. Add
            the plugins you actually use to your profile, and write how you use them. A note or a guide shows your
            working method, and it gives the rest of the town hall something they can learn from.
          </p>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            Reading someone else's notes, guides, and plugin collection is how you pick up a technique you did not have.
            You see how they work, not just which plugin they own.
          </p>
          <p className="mt-4">
            <Link to="/browse" className="text-sm font-semibold text-lime">
              Browse plugins
            </Link>
          </p>
        </section>

        <section className="mt-10">
          <h2 className="font-display text-2xl font-bold">Feed</h2>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            Stand in the center of the town hall and people-watch until you see or hear something intriguing.
          </p>
          <p className="mt-4">
            <Link to="/feed" className="text-sm font-semibold text-lime">
              Open the feed
            </Link>
          </p>
        </section>

        <section className="mt-10">
          <h2 className="font-display text-2xl font-bold">Tips</h2>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            By default, every account is allotted its own bitcoin wallet for tips, if you choose to use it. The wallet
            is created in your browser with the Wavelength SDK, on Lightning, using Bitcoin mainnet. You pick a password
            and write down the seed. It is shown once, and you have to enter three of the words before an address is
            published. Plugin Party never stores the seed, never holds the keys, and cannot recover the wallet. People
            who tip you see a QR code and that address.
          </p>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            If you'd rather use something else, skip the wallet. The same Tips section takes a Venmo, Cash App,
            Lightning address, or any other link, handle, or address. Mark one method first. That is the one people see.
          </p>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            The bitcoin address on a profile looks like a normal one, and it starts with bc1. A tip is real mainnet
            bitcoin sent to that address. The sender pays the miner fee. The coins do not stay there the way they would
            in a normal wallet. They are swept into the Plugin Party wallet, and the producer spends them from that
            wallet as Lightning, or moves them out to a normal bitcoin address. They cannot spend them by passing that
            same address around. One payment can be at most 50,000 sats. The wallet holds at most 300,000 sats. A
            larger send can fail to arrive. Spending has its own fee, and it is shown before the producer confirms.
          </p>
        </section>

        <section className="mt-10">
          <h2 className="font-display text-2xl font-bold">Points (gas)</h2>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            Gas is how the community marks useful work. Anyone signed in can gas up someone else's note, guide, clip,
            or sound. You can't gas up your own posts from the flame button. Posting still counts toward your score,
            because sharing it is the first gas.
          </p>
          <ul className="mt-4 space-y-2 text-sm leading-relaxed text-muted">
            <li>
              <span className="font-semibold text-fg">Job board</span> is 5 points for posting a job, and 5 points for
              the producer who accepts it.
            </li>
            <li>
              <span className="font-semibold text-fg">Song of the day</span> is 5 points, once a day. A SoundCloud, Bandcamp, or Audius link plays in the post, or you upload a sound up to 42 MB.
            </li>
            <li>
              <span className="font-semibold text-fg">Notes, clips, and sounds</span> are 1 point each, including the
              point you earn for posting.
            </li>
            <li>
              <span className="font-semibold text-fg">Guides</span> are 3 points each. Longer write-ups that teach how
              you actually use a tool are worth more.
            </li>
            <li>
              <span className="font-semibold text-fg">Ranking a plugin</span> is 1 point. Head-to-head comparisons place
              a plugin on your personal board for that category.
            </li>
          </ul>
        </section>

        <section className="mt-10">
          <h2 className="font-display text-2xl font-bold">Streaks</h2>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            A day counts toward your streak when you post a job, accept a job, complete a job, post a song or album of
            the day, rank a new plugin, post a note, publish a guide, or upload a clip or sound. Doing more than one of
            those on the same day still counts as one day. Streaks reward showing up, on a job or in the town hall.
          </p>
        </section>

        <section className="mt-10">
          <h2 className="font-display text-2xl font-bold">Rankings</h2>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            Your board is personal and per category. A short series of "which is better?" questions seats a plugin in
            your ordered list. Strength shows as fire once a category has enough plugins to compare. Your EQ list never
            mixes with your reverb list. A ranking is curation: which tools you actually stand behind.
          </p>
        </section>

        <section className="mt-10">
          <h2 className="font-display text-2xl font-bold">Super fire</h2>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            Gas up is the small flame, and you can use it as often as you want. Super fire is the larger teal flame
            beside it. You get one super fire a day, so save it for the best thing you see: a note, a guide, a clip, or
            a sound. The person who made it gets 10 gas points. You get 2 gas points for spending it. You can't super
            fire your own post, and a new one doesn't show up until the next day.
          </p>
        </section>

        <section className="mt-10">
          <h2 className="font-display text-2xl font-bold">Contribution scores and Top Contributors</h2>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            The Top Contributors board ranks producers by gas points received, for the week, the month, or all time. It
            surfaces people who take bounties and people who share useful notes, guides, clips, and sounds. Profiles
            show your gas total unless you choose to stay behind the scenes, which hides points from your profile and
            keeps you off public boards while you still contribute.
          </p>
        </section>

        <section className="mt-10 border-t-2 border-line pt-8">
          <p className="text-sm text-muted">
            Post a bounty when a song needs a specific pass. Open the feed when you want the town hall. Sign in with
            Discord, email, or a wallet when you're ready to take one.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link to="/jobs">
              <PrimaryButton type="button">Open the job board</PrimaryButton>
            </Link>
            <Link
              to="/feed"
              className="inline-flex h-11 items-center border-2 border-line bg-surface px-4 text-sm font-bold text-fg"
            >
              Open the feed
            </Link>
            {!signedIn ? (
              <Link
                to="/sign-in"
                onClick={() => rememberReturn()}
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
