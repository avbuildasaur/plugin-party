import type { FormEvent, ReactNode } from "react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { AudioLines, Bell, Briefcase, LayoutGrid, Medal, Music2, Trophy } from "lucide-react";
import { currentUser, useParty } from "@/lib/store";
import { signOut, useSupabaseAuth } from "@/lib/supabase-auth";
import { accountAvatar, sessionLabel, signInMethodLabel, usableName, usernameError } from "@/lib/account-name";
import { solanaAddressFromAccount } from "@/lib/solana";
import { previewPathPrefix } from "@/lib/preview-path-prefix";
import { rememberReturn, takeReturn } from "@/lib/return-to";
import { subscribeBtcRate } from "@/lib/btc-rate";
import { useJobBoard } from "@/lib/job-board";
import { decodePostTarget, describeNotice, loadNotices, markNoticesRead, type Notice } from "@/lib/notifications";
import { Avatar, cn, LimitWarning, PrimaryButton, TextInput } from "./ui";

const NAV = [
  { to: "/jobs", label: "Job Board", short: "Jobs", icon: Briefcase, exact: false },
  { to: "/feed", label: "Feed", short: "Feed", icon: AudioLines, exact: false },
  { to: "/browse", label: "Plugins", short: "Plugins", icon: LayoutGrid, exact: false },
  { to: "/leaderboard", label: "Top Contributors", short: "Top", icon: Trophy, exact: false },
  { to: "/early", label: "Early Adopters", short: "Early", icon: Medal, exact: false },
  { to: "/about", label: "About", short: "About", icon: Music2, exact: false },
] as const;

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
        <LimitWarning reached={value.length >= 24} message="Usernames stop at 24 characters." />
        {error ? <p className="mt-2 text-sm text-tan">{error}</p> : null}
        <PrimaryButton type="submit" className="mt-4" disabled={saving}>
          {saving ? "Saving…" : "Save username"}
        </PrimaryButton>
      </form>
    </div>
  );
}

function BellMenu({ userId }: { userId: string }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Notice[]>([]);
  const panel = useRef<HTMLDivElement>(null);
  const openRef = useRef(false);
  const jobs = useJobBoard((state) => state.jobs);
  const plugins = useParty((state) => state.plugins);
  const users = useParty((state) => state.users);
  const unread = items.filter((item) => !item.read).length;

  useEffect(() => {
    openRef.current = open;
  }, [open]);

  useEffect(() => {
    let stop = false;
    const pull = () => {
      void loadNotices(userId).then((latest) => {
        if (stop) return;
        if (openRef.current) {
          setItems(latest.map((item) => ({ ...item, read: true })));
          if (latest.some((item) => !item.read)) void markNoticesRead(userId);
          return;
        }
        setItems(latest);
      });
    };
    pull();
    const timer = window.setInterval(pull, 20000);
    window.addEventListener("focus", pull);
    return () => {
      stop = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", pull);
    };
  }, [userId]);

  useEffect(() => {
    if (!open) return;
    function onPointer(event: MouseEvent) {
      if (!panel.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    window.addEventListener("mousedown", onPointer);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onPointer);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function toggle() {
    setOpen((current) => {
      const next = !current;
      if (next && items.some((item) => !item.read)) {
        setItems((list) => list.map((item) => ({ ...item, read: true })));
        void markNoticesRead(userId);
      }
      return next;
    });
  }

  return (
    <div className="relative shrink-0" ref={panel}>
      <button
        type="button"
        aria-label={unread > 0 ? `${unread} unread notifications` : "Notifications"}
        aria-expanded={open}
        onClick={toggle}
        className="relative inline-flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden border-2 border-line bg-surface-2 text-fg hover:border-indigo"
      >
        <Bell className="h-4 w-4" aria-hidden="true" />
        {unread > 0 ? (
          <span className="absolute right-0 top-0 flex h-4 min-w-4 items-center justify-center bg-lime px-0.5 text-xs font-bold leading-none text-ink">
            {unread > 9 ? "9+" : unread}
          </span>
        ) : null}
      </button>
      {open ? (
        <div className="absolute right-0 z-40 mt-2 w-72 border-2 border-line bg-surface sm:w-80">
          <p className="border-b-2 border-line px-3 py-2 text-xs font-semibold uppercase tracking-[0.16em] text-muted">Notifications</p>
          {items.length === 0 ? (
            <p className="px-3 py-3 text-sm text-muted">Nothing yet.</p>
          ) : (
            <ul className="max-h-80 overflow-y-auto">
              {items.map((item) => {
                const local = users.find((person) => person.id === item.actorId);
                const actorName = usableName(local?.name) || item.actorName;
                const post = decodePostTarget(item.targetId);
                const plugin = post ? plugins.find((entry) => entry.id === post.pluginId) : undefined;
                const job = jobs.find((entry) => entry.id === item.targetId);
                const jobMissing = jobs.length > 0 && (!job || Boolean(job.deleted));
                const pluginMissing = Boolean(post) && plugins.length > 0 && !plugin;
                const line = describeNotice({
                  kind: item.kind,
                  actorName,
                  targetId: item.targetId,
                  jobTitle: job ? job.problem || job.brief : null,
                  jobMissing,
                  pluginName: plugin?.name,
                  pluginMissing,
                });
                const className = "block px-3 py-3 text-sm leading-relaxed text-fg hover:bg-surface-2";
                return (
                  <li key={item.id} className="border-b-2 border-line last:border-b-0">
                    {line.href?.startsWith("/jobs#") ? (
                      <Link to="/jobs" hash={line.href.slice("/jobs#".length)} onClick={() => setOpen(false)} className={className}>
                        {line.text}
                      </Link>
                    ) : line.href?.startsWith("/plugin/") ? (
                      <Link
                        to="/plugin/$pluginId"
                        params={{ pluginId: line.href.slice("/plugin/".length).split("#")[0] }}
                        hash={line.href.split("#")[1]}
                        onClick={() => setOpen(false)}
                        className={className}
                      >
                        {line.text}
                      </Link>
                    ) : (
                      <p className="px-3 py-3 text-sm leading-relaxed text-fg">{line.text}</p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}

function Wordmark() {
  return (
    <Link to="/feed" className="flex min-w-0 items-end gap-1">
      <img src="/logo.png" alt="" className="h-8 w-8 shrink-0 object-contain object-bottom" />
      <span className="truncate font-display text-xl/tight font-bold tracking-tight text-fg">
        Plugin<span className="text-lime">Party</span>
      </span>
    </Link>
  );
}

function AccountLinks({ stacked = false, onNavigate }: { stacked?: boolean; onNavigate?: () => void }) {
  const user = useParty(currentUser);
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const [isolated, setIsolated] = useState(false);
  const [prefix, setPrefix] = useState("");
  useEffect(() => {
    setIsolated(window.crossOriginIsolated);
    setPrefix(previewPathPrefix(window.location.hostname, window.location.pathname) ?? "");
  }, []);
  if (user.id === "guest") return null;
  const items = [
    { key: "profile", label: "My Profile", href: `/profile/${user.id}`, active: pathname.startsWith("/profile/") },
    { key: "wallet", label: "My Wallet", href: "/wallet", active: pathname === "/wallet" },
    { key: "plugins", label: "My Plugins", href: "/plugins", active: pathname === "/plugins" },
    { key: "friends", label: "My Friends", href: "/friends", active: pathname.startsWith("/friends") },
    { key: "streak", label: "My Streak", href: "/streaks", active: pathname.startsWith("/streaks") },
    { key: "activity", label: "My Activity", href: "/activity", active: pathname.startsWith("/activity") },
  ] as const;
  return (
    <nav className={cn("flex gap-2", stacked ? "flex-col" : "flex-wrap")} aria-label="Your pages">
      {items.map((item) => {
        const className = cn(
          "inline-flex h-11 items-center border-2 px-3 text-sm font-bold",
          stacked && "justify-center",
          item.active ? "border-lime bg-lime text-ink" : "border-line text-fg hover:border-indigo",
        );
        if (item.key === "wallet") {
          return (
            <a key={item.key} href={`${prefix}${item.href}`} onClick={onNavigate} className={className}>
              {item.label}
            </a>
          );
        }
        if (isolated) {
          return (
            <a key={item.key} href={`${prefix}${item.href}`} onClick={onNavigate} className={className}>
              {item.label}
            </a>
          );
        }
        if (item.key === "profile") {
          return (
            <Link key={item.key} to="/profile/$userId" params={{ userId: user.id }} onClick={onNavigate} className={className}>
              {item.label}
            </Link>
          );
        }
        return (
          <Link key={item.key} to={item.href} onClick={onNavigate} className={className}>
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

export { AccountLinks };

function signedInPicture(stored: string | undefined, live: string): string {
  for (const value of [stored, live]) {
    const text = value?.trim() ?? "";
    if (/^https?:\/\//i.test(text) || text.startsWith("/")) return text;
  }
  return "";
}

function AccountMenu({ avatar, name, method }: { avatar: string; name: string; method: string }) {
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
        className="h-8 w-8 overflow-hidden border-2 border-line bg-surface-2 hover:border-indigo"
      >
        <Avatar name={name} src={avatar} seed={user.id} className="h-full w-full border-0" />
      </button>
      {open ? (
        <div className="absolute right-0 z-40 mt-2 w-56 border-2 border-line bg-surface p-3">
          <AccountLinks stacked onNavigate={() => setOpen(false)} />
          {method ? <p className="mt-3 text-xs text-muted">Signed in with {method}</p> : null}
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
  short,
  icon: Icon,
  exact,
  compact,
  onNavigate,
}: {
  to: (typeof NAV)[number]["to"];
  label: string;
  short: string;
  icon: (typeof NAV)[number]["icon"];
  exact: boolean;
  compact?: boolean;
  onNavigate?: () => void;
}) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const [isolated, setIsolated] = useState(false);
  useEffect(() => {
    setIsolated(window.crossOriginIsolated);
  }, []);
  const active = exact ? pathname === to : pathname === to || pathname.startsWith(`${to}/`);
  const className = cn(
    "nav-link group relative flex items-center gap-2.5 overflow-hidden",
    compact ? "h-14 min-w-0 flex-col justify-center gap-0.5 border-t-2 px-1" : "h-11 border-l-[3px] px-3",
    active
      ? "nav-link-active border-lime bg-surface text-fg"
      : "border-transparent text-muted hover:border-lime/50 hover:bg-surface-2 hover:text-lime",
  );
  const body = (
    <>
      <Icon
        className={cn("nav-link-icon h-4 w-4 shrink-0", active ? "text-lime" : "text-current group-hover:text-lime")}
        aria-hidden="true"
      />
      <span
        className={cn(
          "nav-link-label font-edge text-[13px] font-semibold uppercase tracking-[0.08em]",
          compact && "w-full truncate text-center text-[10px] leading-tight tracking-normal",
        )}
      >
        {compact ? short : label}
      </span>
    </>
  );
  if (isolated) {
    const prefix = previewPathPrefix(window.location.hostname, window.location.pathname) ?? "";
    return (
      <a href={`${prefix}${to}`} onClick={onNavigate} className={className}>
        {body}
      </a>
    );
  }
  return (
    <Link to={to} onClick={onNavigate} className={className}>
      {body}
    </Link>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const [, setDollarTick] = useState(0);
  useEffect(() => subscribeBtcRate(() => setDollarTick((tick) => tick + 1)), []);
  const user = useParty(currentUser);
  const adoptAccount = useParty((state) => state.adoptAccount);
  const refreshFromServer = useParty((state) => state.refreshFromServer);
  const setDisplayName = useParty((state) => state.setDisplayName);
  const { user: account, session, loading } = useSupabaseAuth();
  const signedIn = !loading && Boolean(account);
  const token = session?.access_token;
  const avatarUrl = accountAvatar(account, token);
  const fromProfile = account && user.id === account.id ? user.name : "";
  const label = sessionLabel(account, token, fromProfile);
  const method = signInMethodLabel(account, token);
  const needsName = Boolean(account) && !label;
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    if (useParty.persist.hasHydrated()) {
      setHydrated(true);
      return;
    }
    return useParty.persist.onFinishHydration(() => setHydrated(true));
  }, []);

  useEffect(() => {
    if (loading || !account) return;
    const back = takeReturn();
    if (!back) return;
    const here = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (here !== back) window.location.replace(back);
  }, [loading, account]);

  useLayoutEffect(() => {
    if (!hydrated || loading) return;
    if (account) {
      const name = label;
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
  }, [hydrated, loading, account, adoptAccount, refreshFromServer, label, user.id]);

  useEffect(() => {
    if (!hydrated || loading) return;
    const pull = () => {
      if (document.visibilityState === "hidden") return;
      if (account) {
        void refreshFromServer({
          id: account.id,
          name: label,
          email: account.email ?? "",
          solanaAddress: solanaAddressFromAccount(account),
        });
        return;
      }
      void refreshFromServer(null);
    };
    const timer = window.setInterval(pull, 15000);
    window.addEventListener("focus", pull);
    document.addEventListener("visibilitychange", pull);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", pull);
      document.removeEventListener("visibilitychange", pull);
    };
  }, [hydrated, loading, account, label, refreshFromServer]);

  return (
    <div className="min-h-dvh overflow-x-clip bg-bg text-fg">
      <div className="mx-auto flex w-full max-w-6xl">
        <aside className="sticky top-0 hidden h-dvh w-56 shrink-0 flex-col overflow-y-auto border-r-2 border-line px-4 py-6 md:flex">
          <Wordmark />
          <nav className="mt-8 flex flex-col gap-1">
            {NAV.map((item) => (
              <NavLink key={item.to} {...item} />
            ))}
          </nav>
        </aside>
        <div className="min-w-0 flex-1">
          <header className="flex items-center justify-between gap-3 border-b-2 border-line px-4 py-3 md:justify-end md:px-8">
            <div className="min-w-0 md:hidden">
              <Wordmark />
            </div>
            <div className="flex min-w-0 items-center justify-end gap-2">
              {signedIn ? (
                <>
                  <p className="hidden min-w-0 truncate text-xs text-muted sm:block">{label ? `Signed in as ${label}` : "Signed in"}</p>
                  <AccountMenu avatar={signedInPicture(user.avatarUrl, avatarUrl)} name={label || "You"} method={method} />
                  <BellMenu userId={account?.id || user.id} />
                </>
              ) : (
                <Link
                  to="/sign-in"
                  onClick={() => rememberReturn()}
                  className="inline-flex h-11 shrink-0 items-center border-2 border-lime bg-lime px-3 text-sm font-bold text-ink"
                >
                  Sign in
                </Link>
              )}
            </div>
          </header>
          <main className="min-w-0 px-4 py-6 pb-24 md:px-8 md:py-8 md:pb-10">{children}</main>
        </div>
      </div>
      {needsName ? <UsernamePrompt onSave={setDisplayName} /> : null}
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-6 border-t-2 border-line bg-bg pb-[env(safe-area-inset-bottom)] md:hidden">
        {NAV.map((item) => (
          <NavLink key={item.to} {...item} compact />
        ))}
      </nav>
    </div>
  );
}
