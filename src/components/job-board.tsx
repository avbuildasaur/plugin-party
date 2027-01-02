import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { X } from "lucide-react";
import { TipQr } from "@/components/tip-qr";
import { ThemedAudio } from "@/components/themed-audio";
import { JobPay } from "@/components/job-pay";
import { Avatar, cn, FieldLabel, GhostButton, LimitWarning, Pill, PrimaryButton, TextInput } from "@/components/ui";
import {
  formatBounty,
  formatUsd,
  onAutoList,
  ownsJob,
  parseNames,
  satsFromUsd,
  usdAmount,
  useJobBoard,
  type BoardActor,
  type BoardAudio,
  type BoardJob,
  type BoardThread,
  type JobHear,
  type JobPack,
} from "@/lib/job-board";
import { uploadJobZip, uploadReferenceSound, jobZipDownloadUrl, soundPublicUrl, isRealProfile } from "@/lib/remote";
import { rememberReturn } from "@/lib/return-to";
import { bountyPayable } from "@/lib/standing-invoice";
import { supabase } from "@/lib/supabase";
import { MAINNET_VTXO_CAP_SAT, ONCHAIN_MIN_SAT, estimatedJobFeeSat, isMainnetBoardingAddress, jobFeeWarning, jobPayAddress } from "@/lib/bitcoin-address";
import { useParty } from "@/lib/store";
import { SONG_MAX_BYTES, isAudioFile, prepareSongLink, songFileTitle } from "@/lib/song-day";

type FilterId = "all" | "auto";

function tokenParts(value: string): { head: string; token: string } {
  const index = value.lastIndexOf(",");
  if (index < 0) return { head: "", token: value };
  return { head: value.slice(0, index + 1), token: value.slice(index + 1) };
}

function withUsername(value: string, name: string): string {
  const head = tokenParts(value).head.replace(/\s+$/, "");
  const joiner = head ? (head.endsWith(",") ? " " : ", ") : "";
  return `${head}${joiner}${name}, `;
}

function UsernameListInput({
  value,
  onChange,
  disabled,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  className?: string;
}) {
  const users = useParty((state) => state.users);
  const meId = useParty((state) => state.currentUserId);
  const [open, setOpen] = useState(false);
  const [remote, setRemote] = useState<Array<{ id: string; name: string }>>([]);
  const [active, setActive] = useState(0);
  const token = tokenParts(value).token;
  const needle = token.trim().replace(/^@+/, "").toLowerCase();
  const taken = useMemo(() => {
    const head = value.slice(0, value.length - token.length);
    return new Set(parseNames(head).map((name) => name.toLowerCase()));
  }, [value, token]);
  const matches = useMemo(() => {
    const seen = new Set<string>();
    const rows: Array<{ id: string; name: string }> = [];
    for (const person of [...users.map((user) => ({ id: user.id, name: user.name })), ...remote]) {
      const name = person.name.trim().replace(/^@+/, "");
      const key = name.toLowerCase();
      if (!name || !isRealProfile(person.id) || person.id === meId || taken.has(key) || seen.has(key)) continue;
      if (needle && !key.includes(needle)) continue;
      seen.add(key);
      rows.push({ id: person.id, name });
      if (rows.length >= 8) break;
    }
    return rows;
  }, [users, remote, meId, taken, needle]);

  useEffect(() => {
    if (!open || needle.length < 2) {
      setRemote([]);
      return;
    }
    let cancel = false;
    const timer = window.setTimeout(() => {
      void supabase.rpc("search_profiles", { query: needle }).then(({ data }) => {
        if (!cancel) setRemote((data ?? []) as Array<{ id: string; name: string }>);
      });
    }, 160);
    return () => {
      cancel = true;
      window.clearTimeout(timer);
    };
  }, [open, needle]);

  useEffect(() => {
    setActive(0);
  }, [needle]);

  function choose(name: string) {
    onChange(withUsername(value, name));
    setOpen(true);
  }

  return (
    <div className={cn("relative", className)}>
      <TextInput
        value={value}
        disabled={disabled}
        autoComplete="off"
        placeholder="voxedit, pitchdoc"
        aria-label="Usernames who can accept instantly"
        aria-expanded={open && matches.length > 0}
        aria-autocomplete="list"
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onChange={(event) => {
          onChange(event.target.value);
          setOpen(true);
        }}
        onKeyDown={(event) => {
          if (!open || matches.length === 0) return;
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setActive((index) => (index + 1) % matches.length);
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setActive((index) => (index - 1 + matches.length) % matches.length);
          } else if (event.key === "Enter" && needle) {
            event.preventDefault();
            const pick = matches[Math.min(active, matches.length - 1)];
            if (pick) choose(pick.name);
          } else if (event.key === "Escape") {
            setOpen(false);
          }
        }}
      />
      {open && !disabled && matches.length > 0 ? (
        <ul className="absolute z-30 mt-1 max-h-56 w-full overflow-y-auto border-2 border-line bg-surface" role="listbox">
          {matches.map((person, index) => (
            <li key={person.id}>
              <button
                type="button"
                role="option"
                aria-selected={index === active}
                onMouseDown={(event) => {
                  event.preventDefault();
                  choose(person.name);
                }}
                className={cn("block w-full px-3 py-2 text-left text-sm font-semibold", index === active ? "bg-lime text-ink" : "hover:text-lime")}
              >
                {person.name}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

const fieldClass = "w-full border-2 border-line bg-bg px-3 py-2 text-sm text-fg placeholder:text-muted";

function todayISO(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

export function formatJobDue(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return value;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

async function compressShot(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Use an image file.");
  if (file.size > 12 * 1024 * 1024) throw new Error("That image is over 12 MB.");
  const bitmap = await createImageBitmap(file);
  const max = 960;
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    throw new Error("Couldn't read that image.");
  }
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  let quality = 0.72;
  let data = canvas.toDataURL("image/jpeg", quality);
  while (data.length > 180000 && quality > 0.4) {
    quality -= 0.12;
    data = canvas.toDataURL("image/jpeg", quality);
  }
  if (data.length > 220000) throw new Error("That image is still too large. Try a smaller screenshot.");
  return data;
}

function posterLabel(job: BoardJob): string {
  return job.posterName || "Someone";
}

function readSound(file: File): Promise<BoardAudio> {
  const named = /\.(wav|mp3|ogg|flac|m4a|aac|webm)$/i.test(file.name);
  if (!file.type.startsWith("audio/") && !named) throw new Error("Use an audio file.");
  if (file.size > 30 * 1024 * 1024) throw new Error("Keep the clip under 30 MB.");
  const mime = file.type.startsWith("audio/")
    ? file.type
    : file.name.toLowerCase().endsWith(".mp3")
      ? "audio/mpeg"
      : file.name.toLowerCase().endsWith(".ogg")
        ? "audio/ogg"
        : file.name.toLowerCase().endsWith(".flac")
          ? "audio/flac"
          : file.name.toLowerCase().endsWith(".m4a") || file.name.toLowerCase().endsWith(".aac")
            ? "audio/mp4"
            : file.name.toLowerCase().endsWith(".webm")
              ? "audio/webm"
              : "audio/wav";
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const raw = String(reader.result || "");
      const src = raw.replace(/^data:[^,]*/, `data:${mime}`);
      if (!src.startsWith("data:audio/")) {
        reject(new Error("Couldn't read that file."));
        return;
      }
      resolve({ name: file.name.slice(0, 80), src });
    };
    reader.onerror = () => reject(new Error("Couldn't read that file."));
    reader.readAsDataURL(file);
  });
}

function posterProfileId(id: string): string | null {
  return isRealProfile(id) ? id : null;
}

export function JobAsk({ job, showAskLabel = true }: { job: BoardJob; showAskLabel?: boolean }) {
  return (
    <div className="flex flex-col gap-4">
      <div>
        {showAskLabel ? <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">The Ask</p> : null}
        <p className={cn("leading-relaxed", showAskLabel ? "mt-1 text-base" : "text-base")}>{job.problem || job.brief}</p>
      </div>
      {job.work ? (
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">What needs to be done</p>
          <p className="mt-1 text-sm leading-relaxed">{job.work}</p>
        </div>
      ) : null}
      {job.done ? (
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">Completion Criteria</p>
          <p className="mt-1 text-sm leading-relaxed">{job.done}</p>
        </div>
      ) : null}
    </div>
  );
}

function JobCard({
  job,
  actor,
  selected,
  requests,
  onOpen,
}: {
  job: BoardJob;
  actor: BoardActor;
  selected: boolean;
  requests: number;
  onOpen: () => void;
}) {
  const mine = ownsJob(job, actor.id);
  const posterId = posterProfileId(job.posterId);
  const label = posterLabel(job);
  return (
    <li
      className={cn(
        "flex h-full min-w-0 flex-col border-2 bg-surface transition-colors duration-150",
        selected ? "border-lime" : "border-line hover:border-indigo",
      )}
    >
      <button type="button" onClick={onOpen} aria-pressed={selected} className="flex flex-1 flex-col p-4 pb-0 text-left">
        <span className="flex flex-wrap items-center gap-1.5">
          <Pill tone="neutral">Bounty</Pill>
          <Pill tone={job.status === "filled" ? "tan" : job.autoAccept ? "lime" : "neutral"}>
            {job.status === "filled" ? "Filled" : job.autoAccept ? "Auto-accept" : "Open"}
          </Pill>
          {mine && requests > 0 ? <Pill tone="violet">{requests} waiting</Pill> : null}
        </span>
        <span className="mt-3 line-clamp-4 font-display text-xl font-bold leading-snug text-fg">{job.problem || job.brief}</span>
        {job.done ? <span className="mt-2 line-clamp-2 text-sm leading-relaxed text-muted">Completion Criteria {job.done}</span> : null}
        {job.image ? <img src={job.image} alt="" className="mt-3 h-36 w-full object-cover" /> : null}
        <span className="mt-3 text-sm font-semibold tabular-nums text-lime">{formatBounty(job.bountySats)}</span>
        <span className="mt-3 flex flex-wrap gap-1.5">
          {job.tags.map((tag) => (
            <Pill key={tag}>{tag}</Pill>
          ))}
        </span>
      </button>
      <JobSound job={job} className="px-4" />
      <div className="mt-auto flex items-center gap-2 px-4 pb-4 pt-4">
        {posterId ? (
          <Link to="/profile/$userId" params={{ userId: posterId }} className="flex min-w-0 items-center gap-2 hover:text-lime">
            <Avatar name={label} seed={job.posterId} className="h-8 w-8" />
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold">
                {label}
                {mine ? <span className="font-normal text-muted"> · your post</span> : null}
              </span>
              <span className="block truncate text-xs text-muted">{[job.length, job.turnaround ? `Due ${formatJobDue(job.turnaround)}` : ""].filter(Boolean).join(" · ")}</span>
            </span>
          </Link>
        ) : (
          <span className="flex min-w-0 items-center gap-2">
            <Avatar name={label} seed={job.posterId} className="h-8 w-8" />
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold">
                {label}
                {mine ? <span className="font-normal text-muted"> · your post</span> : null}
              </span>
              <span className="block truncate text-xs text-muted">{[job.length, job.turnaround ? `Due ${formatJobDue(job.turnaround)}` : ""].filter(Boolean).join(" · ")}</span>
            </span>
          </span>
        )}
      </div>
    </li>
  );
}

function MessageList({ threadId, actorId }: { threadId: string; actorId: string }) {
  const messages = useJobBoard((state) => state.messages);
  const visible = useMemo(
    () => messages.filter((item) => item.threadId === threadId),
    [messages, threadId],
  );
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = scroller.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [threadId, visible.length]);
  return (
    <div ref={scroller} className="flex max-h-64 flex-col gap-2 overflow-y-auto">
      {visible.map((message) => {
        const mine = message.authorId === actorId;
        return (
          <div key={message.id} className={cn("border-2 px-3 py-2", mine ? "border-lime bg-bg" : "border-line bg-bg")}>
            <p className="text-xs font-semibold text-muted">{mine ? "You" : message.authorName}</p>
            {message.body ? <p className="mt-1 text-sm leading-relaxed">{message.body}</p> : null}
            {message.audio?.src ? (
              <div className="mt-2 border-2 border-line bg-surface">
                <p className="truncate border-b-2 border-line px-3 py-1.5 text-sm font-semibold">{message.audio.name}</p>
                <div className="px-3 py-2">
                  <ThemedAudio src={message.audio.src} framed={false} />
                </div>
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

function Composer({
  placeholder,
  emphasis = false,
  onSend,
}: {
  placeholder: string;
  emphasis?: boolean;
  onSend: (body: string, audio?: BoardAudio) => void;
}) {
  const [body, setBody] = useState("");
  const [audio, setAudio] = useState<BoardAudio | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const Send = emphasis ? PrimaryButton : GhostButton;
  function submit(event: FormEvent) {
    event.preventDefault();
    const text = body.trim();
    if (!text && !audio) return;
    onSend(text, audio ?? undefined);
    setBody("");
    setAudio(null);
    setError(null);
  }
  return (
    <form onSubmit={submit} className="mt-3">
      <textarea
        value={body}
        onChange={(event) => setBody(event.target.value)}
        placeholder={placeholder}
        rows={3}
        maxLength={2000}
        aria-label="Message"
        className={fieldClass}
      />
      <LimitWarning reached={body.length >= 2000} message="Messages stop at 2,000 characters." />
      <input
        ref={fileRef}
        type="file"
        accept="audio/*,.wav,.mp3,.ogg,.flac,.m4a,.aac"
        className="sr-only"
        onChange={(event) => {
          const picked = event.target.files?.[0];
          event.target.value = "";
          if (!picked) return;
          void readSound(picked)
            .then((clip) => {
              setAudio(clip);
              setError(null);
            })
            .catch((err: unknown) => setError(err instanceof Error ? err.message : "Couldn't read that file."));
        }}
      />
      {audio ? (
        <p className="mt-2 flex items-center justify-between gap-3 border-2 border-line bg-surface px-3 py-2 text-sm">
          <span className="truncate font-semibold">{audio.name}</span>
          <button type="button" onClick={() => setAudio(null)} className="shrink-0 text-xs font-semibold text-muted">
            Remove
          </button>
        </p>
      ) : null}
      {error ? <p className="mt-2 text-sm font-medium text-tan">{error}</p> : null}
      <div className="mt-2 flex flex-wrap gap-2">
        <GhostButton type="button" onClick={() => fileRef.current?.click()}>
          Attach sound
        </GhostButton>
        <Send type="submit" disabled={!body.trim() && !audio}>
          Send
        </Send>
      </div>
    </form>
  );
}

function PayBlock({ job, actor, payNonce = 0 }: { job: BoardJob; actor: BoardActor; payNonce?: number }) {
  const setWorkerAddress = useJobBoard((state) => state.setWorkerAddress);
  const markBountySent = useJobBoard((state) => state.markBountySent);
  const markBountyReceived = useJobBoard((state) => state.markBountyReceived);
  const markComplete = useJobBoard((state) => state.markComplete);
  const people = useParty((state) => state.users);
  const payTo = jobPayAddress(people.find((person) => person.id === job.assigneeId)?.tipAddress, job.workerAddress);
  const [address, setAddress] = useState(job.workerAddress ?? "");
  const [copied, setCopied] = useState(false);
  const [paying, setPaying] = useState(false);
  const [addressNote, setAddressNote] = useState("");
  const [feeWarning, setFeeWarning] = useState("");
  const sectionRef = useRef<HTMLElement>(null);
  const mine = ownsJob(job, actor.id);
  const worker = job.assigneeId === actor.id;
  const shown = (worker ? address : job.workerAddress) || "";
  const payable = bountyPayable(job);

  useEffect(() => {
    setAddress(job.workerAddress ?? "");
  }, [job.id, job.workerAddress]);

  useEffect(() => {
    setPaying(false);
  }, [job.id]);

  useEffect(() => {
    if (!mine || !payable) return;
    let stop = false;
    void fetch("https://mempool.space/api/v1/fees/recommended")
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { halfHourFee?: number } | null) => {
        if (stop || !body) return;
        const warning = jobFeeWarning(estimatedJobFeeSat(body.halfHourFee ?? 0), job.bountySats);
        setFeeWarning(warning ?? "");
      })
      .catch(() => undefined);
    return () => {
      stop = true;
    };
  }, [mine, payable, job.bountySats]);

  useEffect(() => {
    if (payNonce < 1 || !payable || !mine) return;
    setPaying(true);
    sectionRef.current?.scrollIntoView({ block: "nearest" });
  }, [payNonce, payable, mine]);

  async function copy() {
    if (!job.workerAddress) return;
    try {
      await navigator.clipboard.writeText(job.workerAddress);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section ref={sectionRef} className="mt-5 border-2 border-line bg-bg p-3">
      <h3 className="font-display text-xl font-bold">Bounty</h3>
      <p className="mt-1 text-sm leading-relaxed text-muted">
        {formatBounty(job.bountySats)} to {job.assigneeName || "the producer"} when the pass is done. A finished job is paid to their bitcoin address, so it can be paid days later. A tip is separate, and that one only stays open for about an hour.
      </p>
      {job.done ? <p className="mt-2 text-sm leading-relaxed">Done when: {job.done}</p> : null}
      {mine && job.assigneeId && !job.bountySent && !job.completed ? (
        <p className="mt-3 text-sm leading-relaxed text-muted">Mark the job complete before paying. Nothing has been sent.</p>
      ) : null}
      {mine && payable && job.assigneeId ? (
        <div className="mt-3">
          {job.bountySats < ONCHAIN_MIN_SAT ? (
            <p className="text-sm leading-relaxed text-muted">
              This bounty is under {ONCHAIN_MIN_SAT.toLocaleString("en-US")} sats, which is the smallest payment a bitcoin address will take. Nothing was sent.
            </p>
          ) : job.bountySats > 50_000 ? (
            <p className="text-sm leading-relaxed text-muted">
              This bounty is above {MAINNET_VTXO_CAP_SAT.toLocaleString("en-US")} sats, which is the most one payment can send. Nothing was sent.
            </p>
          ) : !payTo ? (
            <p className="text-sm leading-relaxed text-muted">
              {job.assigneeName || "The producer"} has not published a bitcoin address yet. Nothing can be sent. They do that once from their wallet, and then you can pay this whenever you want.
            </p>
          ) : paying ? (
            <JobPay
              recipientName={job.assigneeName || "the producer"}
              address={payTo}
              amountSat={job.bountySats}
              dollarsLabel={formatUsd(job.bountySats)}
              onPaid={() => markBountySent(job.id, actor)}
              onCancel={() => setPaying(false)}
            />
          ) : (
            <>
              {feeWarning ? <p className="mb-2 text-sm leading-relaxed text-tan">{feeWarning}</p> : null}
              <button type="button" onClick={() => setPaying(true)} className="text-sm font-semibold text-fg">
                Pay {job.assigneeName || "the producer"} {formatUsd(job.bountySats)} to their bitcoin address.
              </button>
            </>
          )}
        </div>
      ) : null}
      <div className="mt-3 flex flex-wrap gap-2">
        {job.bountySent ? <Pill tone="lime">Sent</Pill> : null}
        {worker && job.bountySent && !job.bountyReceived ? (
          <GhostButton type="button" onClick={() => markBountyReceived(job.id, actor)}>
            I've received them
          </GhostButton>
        ) : null}
        {job.bountyReceived ? <Pill tone="tan">Received</Pill> : null}
        {!job.completed && (mine || worker) ? (
          <GhostButton type="button" onClick={() => markComplete(job.id, actor)}>
            Mark complete
          </GhostButton>
        ) : null}
        {job.completed ? <Pill tone="tan">Complete</Pill> : null}
      </div>
      <details className="mt-4 border-t-2 border-line pt-3">
        <summary className="cursor-pointer text-sm font-semibold">Advanced</summary>
        {worker ? (
          <form
            className="mt-3"
            onSubmit={(event) => {
              event.preventDefault();
              const next = address.trim().toLowerCase();
              if (!isMainnetBoardingAddress(next)) {
                setAddressNote("Enter a mainnet address that starts with bc1. Nothing was saved.");
                return;
              }
              setAddressNote("");
              setWorkerAddress(job.id, actor, next);
            }}
          >
            <FieldLabel htmlFor="receive-address">Payout address</FieldLabel>
            <TextInput
              id="receive-address"
              value={address}
              onChange={(event) => setAddress(event.target.value)}
              placeholder="bc1…"
              autoComplete="off"
            />
            <GhostButton type="submit" className="mt-2">
              Save address
            </GhostButton>
            {addressNote ? <p className="mt-2 text-sm text-tan">{addressNote}</p> : null}
          </form>
        ) : null}
        {shown && !worker ? (
          <div className="mt-3">
            <TipQr value={shown} />
            <p className="mt-3 break-all text-sm font-semibold">{shown}</p>
            <GhostButton type="button" className="mt-3" onClick={() => void copy()}>
              {copied ? "Copied" : "Copy address"}
            </GhostButton>
          </div>
        ) : null}
        {!shown && mine ? <p className="mt-3 text-sm text-muted">No receive address yet.</p> : null}
        {mine && job.completed && !job.bountySent ? (
          <PrimaryButton type="button" className="mt-3" onClick={() => markBountySent(job.id, actor)} disabled={!job.workerAddress}>
            I paid them outside Plugin Party
          </PrimaryButton>
        ) : null}
      </details>
    </section>
  );
}

function OwnerThread({
  thread,
  actor,
  jobOpen,
  onPay,
}: {
  thread: BoardThread;
  actor: BoardActor;
  jobOpen: boolean;
  onPay?: () => void;
}) {
  const acceptThread = useJobBoard((state) => state.acceptThread);
  const declineThread = useJobBoard((state) => state.declineThread);
  const reply = useJobBoard((state) => state.reply);
  return (
    <section className="border-2 border-line p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="truncate text-sm font-semibold">{thread.workerName}</p>
        <Pill tone={thread.status === "accepted" ? "lime" : thread.status === "declined" ? "tan" : "neutral"}>
          {thread.status === "open" ? "Waiting" : thread.status === "accepted" ? "Accepted" : "Declined"}
        </Pill>
      </div>
      <div className="mt-3">
        <MessageList threadId={thread.id} actorId={actor.id} />
      </div>
      {jobOpen && thread.status === "open" ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <PrimaryButton type="button" onClick={() => acceptThread(thread.id, actor)}>
            Accept
          </PrimaryButton>
          <GhostButton type="button" onClick={() => declineThread(thread.id, actor)}>
            Decline
          </GhostButton>
        </div>
      ) : null}
      {onPay ? (
        <button type="button" onClick={onPay} className="mt-3 text-sm font-semibold text-fg">
          Pay {thread.workerName} to their bitcoin address
        </button>
      ) : null}
      <Composer placeholder={`Reply to ${thread.workerName}`} onSend={(body) => reply(thread.id, actor, body)} />
    </section>
  );
}

function JobDrawer({
  job,
  actor,
  signedIn,
  onNeedSignIn,
  onEdit,
  onClose,
}: {
  job: BoardJob;
  actor: BoardActor;
  signedIn: boolean;
  onNeedSignIn: () => void;
  onEdit: (job: BoardJob) => void;
  onClose: () => void;
}) {
  const allThreads = useJobBoard((state) => state.threads);
  const threads = useMemo(
    () => allThreads.filter((thread) => thread.jobId === job.id),
    [allThreads, job.id],
  );
  const sendMessage = useJobBoard((state) => state.sendMessage);
  const reply = useJobBoard((state) => state.reply);
  const claimJob = useJobBoard((state) => state.claimJob);
  const setAccess = useJobBoard((state) => state.setAccess);
  const deleteJob = useJobBoard((state) => state.deleteJob);
  const mine = ownsJob(job, actor.id);
  const listed = onAutoList(job, actor.name);
  const ownThread = threads.find((thread) => thread.workerId === actor.id);
  const [names, setNames] = useState(job.autoAcceptNames.join(", "));
  const [claimAddress, setClaimAddress] = useState("");
  const [saved, setSaved] = useState(false);
  const [writing, setWriting] = useState(false);
  const [payNonce, setPayNonce] = useState(0);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);

  const allowKey = job.autoAcceptNames.join(", ");
  useEffect(() => {
    setNames(allowKey);
    setSaved(false);
    setClaimAddress("");
    setWriting(false);
    setPayNonce(0);
    title.current?.focus();
  }, [job.id, allowKey]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const who = job.autoAcceptNames.length
    ? job.autoAcceptNames.map((name) => `@${name}`).join(", ")
    : "nobody yet";

  return (
    <div className="fixed inset-0 z-40">
      <button type="button" aria-label="Close job" className="absolute inset-0 bg-bg/80" onClick={onClose} />
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="job-title"
        className="absolute inset-y-0 right-0 flex w-full max-w-md flex-col border-l-2 border-line bg-surface"
      >
        <div className="flex items-start justify-between gap-3 border-b-2 border-line px-4 py-4">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">Bounty</p>
            <p className="mt-1 text-sm font-semibold tabular-nums text-lime">{formatBounty(job.bountySats)}</p>
            <p className="mt-1 text-xs text-muted">{[job.length, job.turnaround ? `Due ${formatJobDue(job.turnaround)}` : ""].filter(Boolean).join(" · ")}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid h-11 w-11 shrink-0 place-items-center border-2 border-line hover:border-indigo"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          <div id="job-title" ref={title} tabIndex={-1} className="outline-none">
            <JobAsk job={job} />
          </div>
          {job.image ? <img src={job.image} alt="" className="mt-4 w-full border-2 border-line object-contain" /> : null}
          <JobSound job={job} />
          <JobFiles job={job} actorId={actor.id} />
          <div className="mt-4 flex items-center gap-2">
            {posterProfileId(job.posterId) ? (
              <Link
                to="/profile/$userId"
                params={{ userId: job.posterId }}
                className="flex min-w-0 items-center gap-2 hover:text-lime"
              >
                <Avatar name={posterLabel(job)} seed={job.posterId} className="h-8 w-8" />
                <p className="truncate text-sm font-semibold">
                  {posterLabel(job)}
                  {mine ? <span className="font-normal text-muted"> · your post</span> : null}
                </p>
              </Link>
            ) : (
              <>
                <Avatar name={posterLabel(job)} seed={job.posterId} className="h-8 w-8" />
                <p className="text-sm font-semibold">{posterLabel(job)}</p>
              </>
            )}
          </div>

          {mine ? (
            <div className="mt-4">
              <div className="flex flex-wrap gap-2">
                <GhostButton type="button" onClick={() => onEdit(job)}>
                  Edit
                </GhostButton>
                <GhostButton type="button" onClick={() => setConfirmDelete((open) => !open)}>
                  Delete
                </GhostButton>
              </div>
              {confirmDelete ? (
                <div className="mt-3 border-2 border-line bg-bg p-3">
                  <p className="text-sm leading-relaxed">Delete this job? The messages go with it.</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <PrimaryButton
                      type="button"
                      disabled={deleting}
                      onClick={() => {
                        setDeleting(true);
                        void deleteJob(actor, job.id).then((error) => {
                          setDeleting(false);
                          if (!error) onClose();
                        });
                      }}
                    >
                      {deleting ? "Deleting…" : "Delete job"}
                    </PrimaryButton>
                    <GhostButton type="button" onClick={() => setConfirmDelete(false)}>
                      Cancel
                    </GhostButton>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          <p className="mt-4 text-sm leading-relaxed text-muted">
            {job.autoAccept
              ? `Auto-accept is on for ${who}. Anyone else has to message first.`
              : "No auto-accept. Message the poster and they decide."}
          </p>

          {job.status === "filled" ? (
            <p className="mt-3 text-sm">
              Filled by{" "}
              {posterProfileId(job.assigneeId ?? "") ? (
                <Link to="/profile/$userId" params={{ userId: job.assigneeId ?? "" }} className="font-semibold hover:text-lime">
                  {job.assigneeName}
                </Link>
              ) : (
                <span className="font-semibold">{job.assigneeName}</span>
              )}
              .
            </p>
          ) : null}

          {mine && job.status === "open" ? (
            <form
              className="mt-4 border-2 border-line bg-bg p-3"
              onSubmit={(event) => {
                event.preventDefault();
                const allow = parseNames(names);
                setAccess(job.id, actor, allow.length > 0, allow);
                setSaved(true);
              }}
            >
              <p className="text-sm font-semibold">Auto-accept these usernames</p>
              <UsernameListInput
                value={names}
                onChange={(next) => {
                  setNames(next);
                  setSaved(false);
                }}
                className="mt-3"
              />
              <p className="mt-2 text-xs text-muted">Comma separated. Names have to match exactly.</p>
              <GhostButton type="submit" className="mt-3">
                {saved ? "Saved" : "Save list"}
              </GhostButton>
            </form>
          ) : null}

          {!mine && ownThread ? (
            <div className="mt-4">
              <MessageList threadId={ownThread.id} actorId={actor.id} />
              {ownThread.status === "declined" ? <p className="mt-3 text-sm text-tan">They passed on this one.</p> : null}
              {ownThread.status === "accepted" ? (
                <Composer placeholder="Send the pass" onSend={(body) => reply(ownThread.id, actor, body)} />
              ) : null}
            </div>
          ) : null}

          {!mine && job.status === "open" && listed && ownThread?.status !== "accepted" ? (
            <form
              className="mt-4 border-2 border-lime bg-bg p-3"
              onSubmit={(event) => {
                event.preventDefault();
                if (!signedIn) {
                  onNeedSignIn();
                  return;
                }
                claimJob(job.id, actor, claimAddress);
              }}
            >
              <p className="text-sm font-semibold">You're on the list. You can take this without messaging.</p>
              <FieldLabel htmlFor="claim-address">Payout address, if you have one</FieldLabel>
              <TextInput
                id="claim-address"
                value={claimAddress}
                onChange={(event) => setClaimAddress(event.target.value)}
                placeholder="Optional"
                autoComplete="off"
                className="mt-2"
              />
              <PrimaryButton type="submit" className="mt-3">
                Accept job
              </PrimaryButton>
            </form>
          ) : null}

          {!mine && job.status === "open" && !listed && ownThread?.status !== "declined" ? (
            <div className="mt-4">
              {ownThread ? null : (
                <p className="text-sm text-muted">No form. A message starts the thread, and they accept or decline.</p>
              )}
              <Composer
                emphasis
                placeholder="I can do this.."
                onSend={(body) => {
                  if (!signedIn) {
                    onNeedSignIn();
                    return;
                  }
                  sendMessage(job.id, actor, body);
                }}
              />
            </div>
          ) : null}

          {!mine && job.status === "open" && listed && ownThread?.status !== "accepted" ? (
            <div className="mt-3">
              {writing ? (
                <Composer
                  placeholder="Or write them first…"
                  onSend={(body) => {
                    if (!signedIn) {
                      onNeedSignIn();
                      return;
                    }
                    sendMessage(job.id, actor, body);
                  }}
                />
              ) : (
                <button type="button" onClick={() => setWriting(true)} className="text-sm font-semibold text-muted hover:text-fg">
                  Message instead
                </button>
              )}
            </div>
          ) : null}

          {mine ? (
            <div className="mt-5 flex flex-col gap-3">
              <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">Messages</h3>
              {threads.length === 0 ? (
                <p className="text-sm text-muted">Nobody has written yet.</p>
              ) : (
                threads.map((thread) => (
                  <OwnerThread
                    key={thread.id}
                    thread={thread}
                    actor={actor}
                    jobOpen={job.status === "open"}
                    onPay={
                      thread.status === "accepted" && thread.workerId === job.assigneeId && bountyPayable(job)
                        ? () => setPayNonce((current) => current + 1)
                        : undefined
                    }
                  />
                ))
              )}
            </div>
          ) : null}

          {job.status === "filled" && (mine || job.assigneeId === actor.id) ? <PayBlock job={job} actor={actor} payNonce={payNonce} /> : null}
        </div>
      </aside>
    </div>
  );
}

function PostDialog({ actor, existing, onClose }: { actor: BoardActor; existing?: BoardJob; onClose: () => void }) {
  const postJob = useJobBoard((state) => state.postJob);
  const updateJob = useJobBoard((state) => state.updateJob);
  const [problem, setProblem] = useState(existing?.problem || existing?.brief || "");
  const [work, setWork] = useState(existing?.work || "");
  const [done, setDone] = useState(existing?.done || "");
  const [bounty, setBounty] = useState(existing ? String(existing.bountySats) : "25000");
  const [unit, setUnit] = useState<"sats" | "usd">("sats");
  const [length, setLength] = useState(existing?.length || "");
  const [turnaround, setTurnaround] = useState(existing?.turnaround || todayISO());
  const [tags, setTags] = useState(existing?.tags.join(", ") || "");
  const [names, setNames] = useState(existing?.autoAcceptNames.join(", ") || "");
  const [shot, setShot] = useState(existing?.image || "");
  const [shotBusy, setShotBusy] = useState(false);
  const [hearMode, setHearMode] = useState<"link" | "file">(existing?.hear?.via === "file" ? "file" : "link");
  const [hearLink, setHearLink] = useState(existing?.hear?.via === "link" ? existing.hear.page || "" : "");
  const [hearFile, setHearFile] = useState<File | null>(null);
  const [keepHear, setKeepHear] = useState(Boolean(existing?.hear));
  const [zipFile, setZipFile] = useState<File | null>(null);
  const [keepFiles, setKeepFiles] = useState(Boolean(existing?.files));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onShot(file: File | undefined) {
    if (!file) return;
    setError("");
    setShotBusy(true);
    try {
      setShot(await compressShot(file));
    } catch (err) {
      setShot("");
      setError(err instanceof Error ? err.message : "Couldn't read that image.");
    } finally {
      setShotBusy(false);
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (shotBusy || busy) return;
    const raw = Number(bounty);
    const amount = unit === "usd" ? satsFromUsd(raw) : Math.round(raw);
    if (problem.trim().length < 8) {
      setError("Say what the ask is.");
      return;
    }
    if (work.trim().length < 8) {
      setError("Say what needs to be done.");
      return;
    }
    if (done.trim().length < 8) {
      setError("Say what the completion criteria are.");
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(turnaround)) {
      setError("Pick the date this should be done by.");
      return;
    }
    if (!Number.isFinite(raw) || raw <= 0 || !Number.isFinite(amount) || amount < 1000 || amount > 500000) {
      setError("Bounty stays between 1,000 and 500,000 sats.");
      return;
    }
    const allow = parseNames(names);
    setBusy(true);
    setError("");
    let hear = existing && keepHear ? existing.hear : undefined;
    const replacingHear = Boolean(hearFile) || (hearMode === "link" && hearLink.trim() !== (existing?.hear?.via === "link" ? existing.hear.page || "" : ""));
    if (replacingHear && (hearFile || hearLink.trim())) {
      const heard = await referenceSound(actor.id, hearMode, hearLink, hearFile);
      if ("error" in heard) {
        setBusy(false);
        setError(heard.error);
        return;
      }
      hear = heard.hear ?? hear;
    }
    let files = existing && keepFiles ? existing.files : undefined;
    if (zipFile) {
      const uploaded = await uploadJobZip(actor.id, zipFile);
      if ("error" in uploaded) {
        setBusy(false);
        setError(uploaded.error);
        return;
      }
      files = { name: zipFile.name.slice(0, 80), path: uploaded.path };
    }
    setBusy(false);
    const input = {
      problem,
      work,
      done,
      bountySats: amount,
      length,
      turnaround,
      tags: parseNames(tags).slice(0, 3),
      image: shot || undefined,
      hear,
      files,
      autoAccept: allow.length > 0,
      autoAcceptNames: allow,
    };
    if (existing) updateJob(actor, existing.id, input);
    else postJob(actor, input);
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-bg/80 px-4">
      <form onSubmit={submit} className="max-h-[90dvh] w-full max-w-lg overflow-y-auto border-2 border-line bg-surface p-5">
        <div className="flex items-start justify-between gap-3">
          <h2 className="font-display text-3xl font-bold">{existing ? "Edit job" : "Post a job"}</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="grid h-11 w-11 place-items-center border-2 border-line">
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="mt-2 text-sm text-muted">
          Say the ask, the work, and the completion criteria. People message you unless their username is on the list.
        </p>
        <div className="mt-4">
          <FieldLabel htmlFor="job-problem">The Ask</FieldLabel>
          <textarea
            id="job-problem"
            value={problem}
            onChange={(event) => setProblem(event.target.value)}
            rows={3}
            maxLength={400}
            placeholder="The autotune on a 4 bar section of my song is off."
            className={fieldClass}
          />
          <LimitWarning reached={problem.length >= 400} message="The ask stops at 400 characters." />
        </div>
        <div className="mt-3">
          <FieldLabel htmlFor="job-work">What needs to be done</FieldLabel>
          <textarea
            id="job-work"
            value={work}
            onChange={(event) => setWork(event.target.value)}
            rows={3}
            maxLength={400}
            placeholder="I included the beat and the vocal. Fix the autotune on the vocal file: correct key, nice tone."
            className={fieldClass}
          />
          <LimitWarning reached={work.length >= 400} message="The work stops at 400 characters." />
        </div>
        <div className="mt-3">
          <FieldLabel htmlFor="job-done">Completion Criteria</FieldLabel>
          <textarea
            id="job-done"
            value={done}
            onChange={(event) => setDone(event.target.value)}
            rows={3}
            maxLength={400}
            placeholder="Send back an updated vocal I can drop in place of that original 4 bar section."
            className={fieldClass}
          />
          <LimitWarning reached={done.length >= 400} message="The completion criteria stop at 400 characters." />
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div>
            <FieldLabel htmlFor="job-bounty">Bounty</FieldLabel>
            <div className="mb-2 flex gap-2">
              <button
                type="button"
                onClick={() => {
                  if (unit === "usd") {
                    const next = satsFromUsd(Number(bounty));
                    if (Number.isFinite(next) && next > 0) setBounty(String(next));
                  }
                  setUnit("sats");
                }}
                className={cn(
                  "h-9 border-2 px-3 text-xs font-bold uppercase tracking-[0.12em]",
                  unit === "sats" ? "border-lime bg-lime text-ink" : "border-line text-muted",
                )}
              >
                Sats
              </button>
              <button
                type="button"
                onClick={() => {
                  if (unit === "sats") {
                    const usd = usdAmount(Number(bounty));
                    if (Number.isFinite(usd) && usd > 0) setBounty(usd.toFixed(2));
                  }
                  setUnit("usd");
                }}
                className={cn(
                  "h-9 border-2 px-3 text-xs font-bold uppercase tracking-[0.12em]",
                  unit === "usd" ? "border-lime bg-lime text-ink" : "border-line text-muted",
                )}
              >
                Dollars
              </button>
            </div>
            <TextInput
              id="job-bounty"
              inputMode="decimal"
              value={bounty}
              onChange={(event) => setBounty(event.target.value)}
            />
            <p className="mt-1 text-xs tabular-nums text-lime">
              {(() => {
                const raw = Number(bounty);
                if (!Number.isFinite(raw) || raw <= 0) return unit === "usd" ? "Enter a bounty in dollars" : "Enter a bounty in sats";
                const sats = unit === "usd" ? satsFromUsd(raw) : Math.round(raw);
                return formatBounty(sats);
              })()}
            </p>
            {unit === "sats" ? (
              <p className="mt-2 text-xs leading-relaxed text-muted">
                Sats are satoshis, the small pieces a bitcoin is split into. One bitcoin is 100,000,000 sats. A bounty
                in sats is a fixed amount of bitcoin. The dollar figure next to it is that same amount in dollars.
              </p>
            ) : null}
          </div>
          <div>
            <FieldLabel htmlFor="job-length">Length</FieldLabel>
            <TextInput id="job-length" value={length} onChange={(event) => setLength(event.target.value)} placeholder="4 bars" />
          </div>
        </div>
        <div className="mt-3">
          <FieldLabel htmlFor="job-when">When should this task be done by</FieldLabel>
          <input
            id="job-when"
            type="date"
            required
            min={existing ? undefined : todayISO()}
            value={turnaround}
            onChange={(event) => setTurnaround(event.target.value)}
            className="h-11 w-full border-2 border-line bg-bg px-3 text-sm text-fg [color-scheme:dark]"
          />
        </div>
        <div className="mt-3">
          <FieldLabel htmlFor="job-tags">Tags</FieldLabel>
          <TextInput id="job-tags" value={tags} onChange={(event) => setTags(event.target.value)} placeholder="Melody, Vocals, Beat" />
        </div>
        <div className="mt-3">
          <FieldLabel htmlFor="job-shot">Screenshot</FieldLabel>
          <input
            id="job-shot"
            type="file"
            accept="image/*"
            onChange={(event) => void onShot(event.target.files?.[0])}
            className="block w-full text-sm text-muted file:mr-3 file:border-2 file:border-line file:bg-bg file:px-3 file:py-2 file:text-sm file:font-semibold file:text-fg"
          />
          <p className="mt-1 text-xs leading-relaxed text-muted">
            Not mandatory. A screenshot is recommended — it gets more eyes on the post.
          </p>
          {shot ? (
            <div className="mt-2">
              <img src={shot} alt="" className="max-h-40 w-full border-2 border-line object-contain" />
              <button type="button" onClick={() => setShot("")} className="mt-2 text-sm font-semibold text-muted hover:text-fg">
                Remove image
              </button>
            </div>
          ) : null}
          {shotBusy ? <p className="mt-1 text-xs text-muted">Reading the image…</p> : null}
        </div>
        <div className="mt-3">
          <FieldLabel>Let them hear it</FieldLabel>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={() => setHearMode("link")}
              className={cn(
                "h-9 border-2 px-3 text-xs font-bold uppercase tracking-[0.12em]",
                hearMode === "link" ? "border-lime bg-lime text-ink" : "border-line text-muted",
              )}
            >
              Link
            </button>
            <button
              type="button"
              onClick={() => setHearMode("file")}
              className={cn(
                "h-9 border-2 px-3 text-xs font-bold uppercase tracking-[0.12em]",
                hearMode === "file" ? "border-lime bg-lime text-ink" : "border-line text-muted",
              )}
            >
              Upload
            </button>
          </div>
          {hearMode === "link" ? (
            <div className="mt-2">
              <TextInput
                value={hearLink}
                onChange={(event) => setHearLink(event.target.value)}
                placeholder="https://soundcloud.com/artist/track"
                aria-label="Song link"
              />
              <p className="mt-1 text-xs leading-relaxed text-muted">Optional. SoundCloud, Bandcamp, or Audius.</p>
              {existing?.hear && keepHear && !hearLink.trim() && !hearFile ? (
                <button type="button" onClick={() => setKeepHear(false)} className="mt-2 text-sm font-semibold text-muted hover:text-fg">
                  Remove the current sound
                </button>
              ) : null}
            </div>
          ) : (
            <div className="mt-2">
              <input
                type="file"
                accept="audio/*,.mp3,.wav,.flac,.ogg,.m4a,.aac,.aiff"
                onChange={(event) => {
                  const picked = event.target.files?.[0];
                  event.target.value = "";
                  if (!picked) return;
                  if (picked.size > SONG_MAX_BYTES) {
                    setHearFile(null);
                    setError("That file is over 42 MB.");
                    return;
                  }
                  if (!isAudioFile(picked)) {
                    setHearFile(null);
                    setError("Upload a sound file.");
                    return;
                  }
                  setError("");
                  setHearFile(picked);
                }}
                className="block w-full text-sm text-muted file:mr-3 file:border-2 file:border-line file:bg-bg file:px-3 file:py-2 file:text-sm file:font-semibold file:text-fg"
              />
              <p className="mt-1 text-xs leading-relaxed text-muted">
                {hearFile ? hearFile.name : existing?.hear?.via === "file" && keepHear ? "The current sound stays unless you upload another." : "Optional. Up to 42 MB. It streams on the job."}
              </p>
              {existing?.hear && keepHear && !hearFile ? (
                <button type="button" onClick={() => setKeepHear(false)} className="mt-2 text-sm font-semibold text-muted hover:text-fg">
                  Remove the current sound
                </button>
              ) : null}
            </div>
          )}
        </div>
        <div className="mt-3">
          <FieldLabel htmlFor="job-zip">Project files</FieldLabel>
          <input
            id="job-zip"
            type="file"
            accept=".zip,application/zip"
            onChange={(event) => {
              const picked = event.target.files?.[0];
              event.target.value = "";
              if (!picked) return;
              const zip = picked.name.toLowerCase().endsWith(".zip") || picked.type === "application/zip" || picked.type === "application/x-zip-compressed";
              if (!zip) {
                setZipFile(null);
                setError("Upload a .zip file.");
                return;
              }
              if (picked.size > 50 * 1024 * 1024) {
                setZipFile(null);
                setError("That zip is over 50 MB.");
                return;
              }
              setError("");
              setZipFile(picked);
            }}
            className="mt-2 block w-full text-sm text-muted file:mr-3 file:border-2 file:border-line file:bg-bg file:px-3 file:py-2 file:text-sm file:font-semibold file:text-fg"
          />
          <p className="mt-1 text-xs leading-relaxed text-muted">
            {zipFile
              ? zipFile.name
              : existing?.files && keepFiles
                ? `${existing.files.name} stays unless you upload another.`
                : "Optional. One zip, up to 50 MB. Anyone can hear the sound. The zip downloads only after someone accepts and you approve them."}
          </p>
          {existing?.files && keepFiles && !zipFile ? (
            <button type="button" onClick={() => setKeepFiles(false)} className="mt-2 text-sm font-semibold text-muted hover:text-fg">
              Remove project files
            </button>
          ) : null}
        </div>
        <p className="mt-4 text-sm font-semibold">Auto-accept certain usernames</p>
        <UsernameListInput value={names} onChange={setNames} className="mt-2" />
        {error ? <p className="mt-3 text-sm text-tan">{error}</p> : null}
        <div className="mt-4 flex flex-wrap gap-2">
          <PrimaryButton type="submit" disabled={shotBusy || busy}>{busy ? "Saving…" : existing ? "Save" : "Post job"}</PrimaryButton>
          <GhostButton type="button" onClick={onClose}>
            Cancel
          </GhostButton>
        </div>
      </form>
    </div>
  );
}

export function JobBoard({ actor, signedIn }: { actor: BoardActor; signedIn: boolean }) {
  const jobs = useJobBoard((state) => state.jobs);
  const threads = useJobBoard((state) => state.threads);
  const syncError = useJobBoard((state) => state.syncError);
  const syncBoard = useJobBoard((state) => state.syncBoard);
  const [filter, setFilter] = useState<FilterId>("all");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);
  const [editing, setEditing] = useState<BoardJob | null>(null);
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const hash = useRouterState({ select: (state) => state.location.hash }).replace(/^#/, "");
  const navigate = useNavigate();
  const seenHash = useRef("");

  useEffect(() => {
    const ready = useJobBoard.persist.rehydrate();
    void Promise.resolve(ready).then(() => syncBoard());
    const timer = window.setInterval(() => void syncBoard(), 20000);
    const onFocus = () => void syncBoard();
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [syncBoard]);

  useEffect(() => {
    if (!hash) {
      seenHash.current = "";
      return;
    }
    if (seenHash.current === hash) return;
    const job = jobs.find((item) => item.id === hash);
    if (!job || job.deleted) return;
    seenHash.current = hash;
    setSelectedId(job.id);
  }, [hash, jobs]);

  function leaveJob() {
    seenHash.current = hash;
    setSelectedId(null);
    if (hash) void navigate({ to: "/jobs", replace: true, hash: "" });
  }

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return jobs.filter((job) => {
      if (job.status !== "open" || job.deleted) return false;
      if (filter === "auto" && !onAutoList(job, actor.name)) return false;
      if (!needle) return true;
      const blob = [job.problem, job.work, job.done, job.brief, job.posterName, job.tags.join(" "), String(job.bountySats)].join(" ").toLowerCase();
      return blob.includes(needle);
    });
  }, [jobs, filter, query, actor.name]);

  const selected = jobs.find((job) => job.id === selectedId) ?? null;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-4xl font-bold tracking-tight">Job Board</h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">
            For a quick turnaround on something specific. Hand off a piece of your project to an expert in your circle to get help on critical components of your song.
          </p>
        </div>
        <PrimaryButton
          type="button"
          onClick={() => {
            if (!signedIn) {
              setNeedsSignIn(true);
              return;
            }
            setPosting(true);
          }}
        >
          Post a job
        </PrimaryButton>
      </div>

      <div className="mt-6 flex flex-col gap-3">
        <TextInput
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search the board"
          aria-label="Search the board"
        />
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter jobs">
          <button
            type="button"
            aria-pressed={filter === "auto"}
            onClick={() => setFilter((current) => (current === "auto" ? "all" : "auto"))}
            className={cn(
              "h-11 border-2 px-3 text-sm font-bold",
              filter === "auto" ? "border-lime bg-lime text-ink" : "border-line bg-surface text-fg hover:border-indigo",
            )}
          >
            Auto-accept
          </button>
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between gap-3">
        <p className="text-sm text-muted">{visible.length} jobs</p>
      </div>
      {syncError ? <p className="mt-2 text-sm text-tan">{syncError}</p> : null}

      {visible.length === 0 ? (
        <p className="mt-6 text-sm text-muted">Nothing on the board matches.</p>
      ) : (
        <ul className="mt-3 grid grid-cols-1 items-stretch gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((job) => (
            <JobCard
              key={job.id}
              job={job}
              actor={actor}
              selected={job.id === selectedId}
              requests={threads.filter((thread) => thread.jobId === job.id && thread.status === "open").length}
              onOpen={() => setSelectedId(job.id)}
            />
          ))}
        </ul>
      )}

      {selected ? (
        <JobDrawer
          job={selected}
          actor={actor}
          signedIn={signedIn}
          onNeedSignIn={() => setNeedsSignIn(true)}
          onEdit={(job) => {
            leaveJob();
            setEditing(job);
          }}
          onClose={leaveJob}
        />
      ) : null}
      {posting ? <PostDialog actor={actor} onClose={() => setPosting(false)} /> : null}
      {editing ? <PostDialog actor={actor} existing={editing} onClose={() => setEditing(null)} /> : null}
      {needsSignIn ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-bg/80 px-4">
          <div className="w-full max-w-md border-2 border-line bg-surface p-5">
            <h2 className="font-display text-3xl font-bold">Sign in</h2>
            <p className="mt-2 text-sm text-muted">Sign in to post a job or accept one. You can still look through the board.</p>
            <Link
              to="/sign-in"
              onClick={() => rememberReturn()}
              className="mt-4 inline-flex h-11 items-center border-2 border-lime bg-lime px-4 text-sm font-bold text-ink"
            >
              Sign in
            </Link>
            <button type="button" onClick={() => setNeedsSignIn(false)} className="mt-3 block text-sm font-semibold text-muted hover:text-fg">
              Not now
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function JobFiles({ job, actorId }: { job: BoardJob; actorId: string }) {
  const threads = useJobBoard((state) => state.threads);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  if (!job.files) return null;
  const approved = threads.some((thread) => thread.jobId === job.id && thread.workerId === actorId && thread.status === "accepted");
  const allowed = ownsJob(job, actorId) || approved;
  async function download() {
    if (!job.files || busy) return;
    setBusy(true);
    setError("");
    const result = await jobZipDownloadUrl(job.files.path);
    setBusy(false);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    const link = document.createElement("a");
    link.href = result.url;
    link.download = job.files.name;
    link.rel = "noopener";
    link.click();
  }
  return (
    <div className="mt-4 border-2 border-line bg-bg p-3">
      <p className="text-sm font-semibold">{job.files.name}</p>
      {allowed ? (
        <PrimaryButton type="button" className="mt-3" disabled={busy} onClick={() => void download()}>
          {busy ? "Opening…" : "Download project files"}
        </PrimaryButton>
      ) : (
        <p className="mt-2 text-sm leading-relaxed text-muted">The sound is open to anyone. The project files unlock after you accept and the poster approves you.</p>
      )}
      {error ? <p className="mt-2 text-sm text-tan">{error}</p> : null}
    </div>
  );
}

export function JobSound({ job, className }: { job: BoardJob; className?: string }) {
  const hear = job.hear;
  if (!hear) return null;
  if (hear.via === "link" && hear.embed) {
    return (
      <iframe
        src={hear.embed}
        title={hear.title}
        className={cn("mt-3 w-full border-2 border-line bg-bg", className)}
        style={{ height: hear.height ?? 166 }}
        allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
        loading="lazy"
      />
    );
  }
  if (hear.via === "file" && hear.path) {
    return (
      <div className={cn("mt-3", className)}>
        <ThemedAudio src={soundPublicUrl(hear.path)} />
      </div>
    );
  }
  return null;
}

async function referenceSound(
  userId: string,
  mode: "link" | "file",
  link: string,
  file: File | null,
): Promise<{ hear?: JobHear } | { error: string }> {
  if (mode === "link") {
    if (!link.trim()) return {};
    const result = await prepareSongLink(link);
    if (!result.ok) return { error: result.error };
    return {
      hear: {
        via: "link",
        title: result.embed.title,
        page: result.embed.page,
        embed: result.embed.embed,
        height: result.embed.height,
      },
    };
  }
  if (!file) return {};
  if (file.size > SONG_MAX_BYTES) return { error: "That file is over 42 MB." };
  if (!isAudioFile(file)) return { error: "Upload a sound file." };
  const uploaded = await uploadReferenceSound(userId, crypto.randomUUID(), file);
  if ("error" in uploaded) return uploaded;
  return { hear: { via: "file", title: songFileTitle(file.name), path: uploaded.path } };
}
