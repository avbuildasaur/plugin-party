import type { FormEvent, ReactNode } from "react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { AudioLines, Flame, LayoutGrid, Music2, Search, Trophy, Users } from "lucide-react";
import { currentUser, useParty } from "@/lib/store";
import { signOut, useSupabaseAuth } from "@/lib/supabase-auth";
import { accountLabel, usableName, usernameError } from "@/lib/account-name";
import { solanaAddressFromAccount } from "@/lib/solana";
import { cn, PrimaryButton, TextInput } from "./ui";

const NAV = [
  { to: "/", label: "My Plugins", icon: LayoutGrid, exact: true },
  { to: "/browse", label: "Browse", icon: Search, exact: false },
  { to: "/feed", label: "Feed", icon: AudioLines, exact: false },
  { to: "/friends", label: "Friends", icon: Users, exact: false },
  { to: "/leaderboard", label: "Top Contributors", icon: Trophy, exact: false },
  { to: "/streaks", label: "Streaks", icon: Flame, exact: false },
  { to: "/about", label: "About", icon: Music2, exact: false },
] as const;

const GUEST_NAV = NAV.filter((item) => item.to === "/browse" || item.to === "/leaderboard" || item.to === "/about");

function UsernamePrompt({ onSave }: { onSave: (name: string) => Promise<string | null> }) {
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const problem = usernameError(value);
    if (problem) {
      setError(problem);
      return;
    }
    setSaving(true);
    setError("");
    const message = await onSave(value.trim());
    setSaving(false);
    if (message) setError(message);
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-bg/80 px-4">
      <form onSubmit={(event) => void submit(event)} className="w-full max-w-md border-2 border-line bg-surface p-5">
        <h2 className="font-display text-3xl font-bold">Choose a username</h2>
        <p className="mt-2 text-sm text-muted">
          This is the name on your profile. Friends will see it instead of a wallet address.
        </p>
        <label className="mt-4 block text-xs font-medium uppercase tracking-[0.16em] text-muted" htmlFor="username">
          Username
        </label>
        <TextInput
          id="username"
          value={value}
          autoFocus
          maxLength={24}
          placeholder="your name"
          onChange={(event) => setValue(event.target.value)}
          className="mt-2"
        />
        {error ? <p className="mt-2 text-sm text-tan">{error}</p> : null}
        <PrimaryButton type="submit" className="mt-4" disabled={saving}>
          {saving ? "Saving…" : "Save username"}
        </PrimaryButton>
      </form>
    </div>
  );
}

function Wordmark({ to }: { to: "/" | "/browse" }) {
  return (
    <Link to={to} className="block min-w-0 truncate">
      <span className="font-display text-xl font-bold tracking-tight text-fg">
        Plugin<span className="text-lime">Party</span>
      </span>
    </Link>
  );
}

function stringField(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function UserSwitcher() {
  const users = useParty((state) => state.users).filter((user) => user.id === "ankit" || user.id === "alexis");
  const currentUserId = useParty((state) => state.currentUserId);
  const switchUser = useParty((state) => state.switchUser);
  return (
    <label className="flex min-w-0 items-center gap-2 text-sm">
      <span className="shrink-0 text-muted">You are</span>
      <select
        aria-label="You are"
        value={currentUserId}
        onChange={(event) => switchUser(event.target.value)}
        className="h-11 min-w-0 border-2 border-line bg-surface px-3 font-semibold text-fg"
      >
        {users.map((user) => (
          <option key={user.id} value={user.id}>
            {user.name}
          </option>
        ))}
      </select>
    </label>
  );
}

function AccountMenu({ avatar, initial }: { avatar: string; initial: string }) {
  const user = useParty(currentUser);
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointer(event: MouseEvent) {
      if (!panel.current?.contains(event.target as Node)) setOpen(false);
    }
    window.addEventListener("mousedown", onPointer);
    return () => window.removeEventListener("mousedown", onPointer);
  }, [open]);

  return (
    <div className="relative shrink-0" ref={panel}>
      <button
        type="button"
        aria-label="Account menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="grid h-8 w-8 place-items-center overflow-hidden border-2 border-line bg-surface-2 text-xs font-bold text-fg hover:border-indigo"
      >
        {avatar ? (
          <img src={avatar} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
        ) : (
          initial
        )}
      </button>
      {open ? (
        <div className="absolute right-0 z-40 mt-2 w-56 border-2 border-line bg-surface p-3">
          {user.id !== "guest" ? (
            <Link
              to="/profile/$userId"
              params={{ userId: user.id }}
              onClick={() => setOpen(false)}
              className="flex h-11 w-full items-center justify-center border-2 border-lime bg-lime text-sm font-bold text-ink"
            >
              My Profile
            </Link>
          ) : null}
          <button
            type="button"
            onClick={() => void signOut()}
            className="mt-3 w-full text-left text-sm font-semibold text-muted hover:text-fg"
          >
            Sign out
          </button>
        </div>
      ) : null}
    </div>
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
        compact ? "h-14 flex-col justify-center gap-0.5 border-t-2 px-1" : "h-11 border-l-[3px] px-3",
        active
          ? "nav-link-active border-lime bg-surface text-fg"
          : "border-transparent text-muted hover:border-lime/50 hover:bg-surface-2 hover:text-lime",
      )}
    >
      <Icon
        className={cn("nav-link-icon h-4 w-4 shrink-0", active ? "text-lime" : "text-current group-hover:text-lime")}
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
  const adoptAccount = useParty((state) => state.adoptAccount);
  const refreshFromServer = useParty((state) => state.refreshFromServer);
  const setDisplayName = useParty((state) => state.setDisplayName);
  const { user: account, loading, devUser } = useSupabaseAuth();
  const signedIn = !loading && Boolean(account);
  const nav = signedIn ? NAV : GUEST_NAV;
  const home = signedIn ? "/" : "/browse";
  const meta = account?.user_metadata ?? {};
  const avatarUrl = stringField(meta.avatar_url) || stringField(meta.picture);
  const fromAuth = usableName(accountLabel(account));
  const fromProfile = account && user.id === account.id ? usableName(user.name) : "";
  const label = fromAuth || fromProfile || (devUser ? user.name : "");
  const needsName = Boolean(account) && !devUser && !fromAuth && !fromProfile;

  useLayoutEffect(() => {
    if (loading) return;
    if (!devUser && account) {
      const name = fromAuth || fromProfile;
      const profile = {
        id: account.id,
        name,
        email: account.email ?? "",
        solanaAddress: solanaAddressFromAccount(account),
      };
      if (name || user.id !== account.id) adoptAccount({ ...profile, name: name || "You" });
      void refreshFromServer(profile);
      return;
    }
    void refreshFromServer(null);
  }, [loading, account, devUser, adoptAccount, refreshFromServer, fromAuth, fromProfile, user.id, meta.global_name, meta.full_name, meta.name, meta.preferred_username, meta.username]);

  return (
    <div className="min-h-dvh bg-bg text-fg">
      <div className="mx-auto flex w-full max-w-6xl">
        <aside className="sticky top-0 hidden h-dvh w-56 shrink-0 flex-col border-r-2 border-line px-4 py-6 md:flex">
          <Wordmark to={home} />
          <p className="mt-1 text-xs text-muted">Discover new plugins with friends</p>
          <nav className="mt-8 flex flex-col gap-1">
            {nav.map((item) => (
              <NavLink key={item.to} {...item} />
            ))}
          </nav>
        </aside>
        <div className="min-w-0 flex-1">
          <header className="flex items-center justify-between gap-3 border-b-2 border-line px-4 py-3 md:justify-end md:px-8">
            <div className="min-w-0 md:hidden">
              <Wordmark to={home} />
              <p className="text-[11px] text-muted">Discover new plugins with friends</p>
            </div>
            <div className="flex min-w-0 items-center justify-end gap-3">
              {signedIn ? (
                <>
                  <p className="min-w-0 truncate text-xs text-muted">{label ? `Signed in as ${label}` : "Signed in"}</p>
                  {devUser ? <UserSwitcher /> : null}
                  <AccountMenu avatar={user.avatarUrl || avatarUrl} initial={(label[0] ?? "?").toUpperCase()} />
                </>
              ) : (
                <Link
                  to="/sign-in"
                  className="inline-flex h-11 shrink-0 items-center border-2 border-lime bg-lime px-3 text-sm font-bold text-ink"
                >
                  Sign in
                </Link>
              )}
            </div>
          </header>
          <main className="px-4 py-6 pb-24 md:px-8 md:py-8 md:pb-10">{children}</main>
        </div>
      </div>
      {needsName ? <UsernamePrompt onSave={setDisplayName} /> : null}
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
