import type { ReactNode } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { AudioLines, Flame, LayoutGrid, Music2, Search, Trophy, Users } from "lucide-react";
import { displayNameFromAuth, walletAddressFromUser } from "@/lib/auth-display";
import { currentUser, useParty } from "@/lib/store";
import { signOut, useSupabaseAuth } from "@/lib/supabase-auth";
import { cn } from "./ui";

const NAV = [
  { to: "/", label: "Contributions", icon: LayoutGrid, exact: true },
  { to: "/browse", label: "Browse", icon: Search, exact: false },
  { to: "/feed", label: "Feed", icon: AudioLines, exact: false },
  { to: "/friends", label: "Friends", icon: Users, exact: false },
  { to: "/leaderboard", label: "Top Contributors", icon: Trophy, exact: false },
  { to: "/streaks", label: "Streaks", icon: Flame, exact: false },
  { to: "/about", label: "About", icon: Music2, exact: false },
] as const;

const GUEST_NAV = NAV.filter(
  (item) => item.to === "/browse" || item.to === "/leaderboard" || item.to === "/about",
);

function Wordmark({ to }: { to: "/" | "/browse" }) {
  return (
    <Link to={to} className="block min-w-0 truncate">
      <span className="font-display text-xl font-bold tracking-tight text-fg">
        Plugin<span className="text-lime">Party</span>
      </span>
    </Link>
  );
}

function UserSwitcher() {
  const users = useParty((state) => state.users);
  const currentUserId = useParty((state) => state.currentUserId);
  const switchUser = useParty((state) => state.switchUser);
  const seedUsers = users.filter((user) => user.id === "ankit" || user.id === "alexis");
  return (
    <label className="flex min-w-0 items-center gap-2 text-sm">
      <span className="shrink-0 text-muted">You are</span>
      <select
        aria-label="You are"
        value={currentUserId}
        onChange={(event) => switchUser(event.target.value)}
        className="h-11 min-w-0 border-2 border-line bg-surface px-3 font-semibold text-fg"
      >
        {seedUsers.map((user) => (
          <option key={user.id} value={user.id}>
            {user.name}
          </option>
        ))}
      </select>
    </label>
  );
}

function NavLink({
  to,
  label,
  icon: Icon,
  exact,
  compact,
}: {
  to: (typeof NAV)[number]["to"];
  label: string;
  icon: (typeof NAV)[number]["icon"];
  exact: boolean;
  compact?: boolean;
}) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const active = exact ? pathname === to : pathname === to || pathname.startsWith(`${to}/`);
  return (
    <Link
      to={to}
      className={cn(
        "nav-link group relative flex items-center gap-2.5 overflow-hidden",
        compact
          ? "h-14 flex-col justify-center gap-0.5 border-t-2 px-1"
          : "h-11 border-l-[3px] px-3",
        active
          ? "nav-link-active border-lime bg-surface text-fg"
          : "border-transparent text-muted hover:border-lime/50 hover:bg-surface-2 hover:text-lime",
      )}
    >
      <Icon
        className={cn(
          "nav-link-icon h-4 w-4 shrink-0 transition-transform duration-150",
          active ? "text-lime" : "text-current group-hover:scale-110 group-hover:text-lime",
        )}
        aria-hidden="true"
      />
      <span
        className={cn(
          "nav-link-label font-edge text-[13px] font-semibold uppercase tracking-[0.08em]",
          compact && "max-w-[4.6rem] text-center text-[9px] leading-tight tracking-[0.04em]",
        )}
      >
        {label}
      </span>
    </Link>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const user = useParty(currentUser);
  const { user: account, loading, devUser } = useSupabaseAuth();
  const signedIn = !loading && Boolean(account);
  const nav = signedIn ? NAV : GUEST_NAV;
  const home = signedIn ? "/" : "/browse";
  const authLabel = account ? displayNameFromAuth(account) : null;
  const wallet = account ? walletAddressFromUser(account) : null;
  const identity = authLabel || account?.email || wallet || null;

  return (
    <div className="min-h-dvh bg-bg text-fg">
      <div className="mx-auto flex w-full max-w-6xl">
        <aside className="sticky top-0 hidden h-dvh w-56 shrink-0 flex-col border-r-2 border-line px-4 py-6 md:flex">
          <Wordmark to={home} />
          <p className="mt-1 text-xs text-muted">Discover new plugins with friends</p>
          <nav className="mt-8 flex flex-col gap-1.5">
            {nav.map((item) => (
              <NavLink key={item.to} {...item} />
            ))}
          </nav>
          <div className="mt-auto">
            {signedIn ? (
              <>
                <p className="mb-2 truncate text-xs text-muted" title={wallet ?? account?.email ?? undefined}>
                  Signed in as {identity ?? user.name}
                </p>
                {devUser ? <UserSwitcher /> : null}
                <button
                  type="button"
                  onClick={() => void signOut()}
                  className="mt-3 text-sm font-semibold text-muted hover:text-fg"
                >
                  Sign out
                </button>
              </>
            ) : (
              <Link
                to="/sign-in"
                className="inline-flex h-11 items-center border-2 border-lime bg-lime px-3 text-sm font-bold text-ink"
              >
                Sign in
              </Link>
            )}
          </div>
        </aside>
        <div className="min-w-0 flex-1">
          <header className="flex items-center justify-between gap-3 border-b-2 border-line px-4 py-3 md:hidden">
            <div className="min-w-0">
              <Wordmark to={home} />
              <p className="truncate text-[11px] text-muted">
                {signedIn && identity ? `Hello ${identity}` : "Discover new plugins with friends"}
              </p>
            </div>
            {signedIn ? (
              <button type="button" onClick={() => void signOut()} className="text-sm font-semibold text-muted">
                Sign out
              </button>
            ) : (
              <Link
                to="/sign-in"
                className="inline-flex h-11 items-center border-2 border-lime bg-lime px-3 text-sm font-bold text-ink"
              >
                Sign in
              </Link>
            )}
          </header>
          <main className="px-4 py-6 pb-24 md:px-8 md:py-8 md:pb-10">{children}</main>
        </div>
      </div>
      <nav
        className={cn(
          "fixed inset-x-0 bottom-0 z-30 grid border-t-2 border-line bg-bg pb-[env(safe-area-inset-bottom)] md:hidden",
          signedIn ? "grid-cols-7" : "grid-cols-3",
        )}
      >
        {nav.map((item) => (
          <NavLink key={item.to} {...item} compact />
        ))}
      </nav>
    </div>
  );
}
