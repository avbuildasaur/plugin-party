import { create } from "zustand";
import { persist } from "zustand/middleware";
import { useParty } from "./store";

export type JobStatus = "open" | "filled";
export type ThreadStatus = "open" | "accepted" | "declined";

export interface BoardJob {
  id: string;
  /** "me" is the sample post owned by whoever is using this device. */
  posterId: string;
  posterName: string;
  brief: string;
  bountySats: number;
  length: string;
  turnaround: string;
  tags: string[];
  /** Optional screenshot, stored as a compressed data URL. */
  image?: string;
  /** A link or uploaded sound so people can hear the part. */
  hear?: JobHear;
  autoAccept: boolean;
  autoAcceptNames: string[];
  status: JobStatus;
  assigneeId?: string;
  assigneeName?: string;
  workerAddress?: string;
  bountySent?: boolean;
  bountyReceived?: boolean;
  createdAt: number;
}

export interface JobHear {
  via: "link" | "file";
  title: string;
  page?: string;
  embed?: string;
  height?: number;
  path?: string;
}

export interface BoardThread {
  id: string;
  jobId: string;
  workerId: string;
  workerName: string;
  status: ThreadStatus;
}

export interface BoardAudio {
  name: string;
  src: string;
}

export interface BoardMessage {
  id: string;
  threadId: string;
  authorId: string;
  authorName: string;
  body: string;
  createdAt: number;
  audio?: BoardAudio;
}

export interface BoardActor {
  id: string;
  name: string;
}

const HOUR = 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 26, 18, 0, 0);

export function normalizeName(value: string): string {
  return value.trim().replace(/^@+/, "").toLowerCase();
}

export function parseNames(raw: string): string[] {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const part of raw.split(/[\s,]+/)) {
    const name = part.trim().replace(/^@+/, "");
    const key = name.toLowerCase();
    if (!name || seen.has(key)) continue;
    seen.add(key);
    names.push(name.slice(0, 24));
  }
  return names.slice(0, 12);
}

export function formatSats(value: number): string {
  return `${new Intl.NumberFormat("en-US").format(value)} sats`;
}

/** USD per bitcoin, 26 Dec 2026. */
const BTC_USD = 49300;
const SATS_PER_BTC = 100_000_000;

export function satsFromUsd(usd: number): number {
  return Math.round((usd / BTC_USD) * SATS_PER_BTC);
}

export function usdAmount(sats: number): number {
  return (sats / SATS_PER_BTC) * BTC_USD;
}

export function formatUsd(sats: number): string {
  const usd = (sats / 100_000_000) * BTC_USD;
  return usd.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function formatBounty(sats: number): string {
  return `${formatSats(sats)} / ${formatUsd(sats)}`;
}

function cleanHear(hear: JobHear | undefined): JobHear | undefined {
  if (!hear) return undefined;
  const title = hear.title.trim().slice(0, 80) || "Sound";
  if (hear.via === "link" && hear.embed?.startsWith("https://")) {
    return {
      via: "link",
      title,
      page: hear.page?.startsWith("http") ? hear.page : undefined,
      embed: hear.embed,
      height: hear.height,
    };
  }
  if (hear.via === "file" && hear.path && !hear.path.includes("..")) {
    return { via: "file", title, path: hear.path };
  }
  return undefined;
}

export function onAutoList(job: BoardJob, name: string): boolean {
  const key = normalizeName(name);
  if (!job.autoAccept || !key || key === "you") return false;
  return job.autoAcceptNames.some((item) => normalizeName(item) === key);
}

export function ownsJob(job: BoardJob, actorId: string): boolean {
  return job.posterId === "me" || job.posterId === actorId;
}

function seedJobs(): BoardJob[] {
  return [
    {
      id: "vocal-4",
      posterId: "mira",
      posterName: "mira.wav",
      brief: "hey can you help me with the autotune for my vocal mixing on this 4 bar loop",
      bountySats: 50000,
      length: "4 bars",
      turnaround: "today",
      tags: ["Autotune", "Vocals"],
      autoAccept: true,
      autoAcceptNames: ["voxedit", "pitchdoc"],
      status: "open",
      createdAt: NOW - HOUR,
    },
    {
      id: "drum-bus",
      posterId: "me",
      posterName: "You",
      brief: "need a second set of ears on the drum bus. glue and a little saturation, nothing that pumps.",
      bountySats: 28000,
      length: "8 bars",
      turnaround: "today",
      tags: ["Drums", "Glue"],
      autoAccept: true,
      autoAcceptNames: ["nico.kicks"],
      status: "open",
      createdAt: NOW - 2 * HOUR,
    },
    {
      id: "bass-di",
      posterId: "low-lane",
      posterName: "low.lane",
      brief: "can you reamp this bass DI? one chorus, dry and wet split.",
      bountySats: 42000,
      length: "one chorus",
      turnaround: "this week",
      tags: ["Bass", "Reamp"],
      autoAccept: true,
      autoAcceptNames: ["amp.room"],
      status: "open",
      createdAt: NOW - 3 * HOUR,
    },
    {
      id: "harmonies",
      posterId: "stack-s",
      posterName: "stack.s",
      brief: "three harmony takes are fighting each other. nudge the pitch, don't sand off the performance.",
      bountySats: 75000,
      length: "one chorus",
      turnaround: "this week",
      tags: ["Harmonies", "Pitch"],
      autoAccept: false,
      autoAcceptNames: [],
      status: "open",
      createdAt: NOW - 5 * HOUR,
    },
    {
      id: "cold-open",
      posterId: "roomtone",
      posterName: "roomtone",
      brief: "lay a melody on this 8 bar loop. simple, in key, something I can sing back.",
      bountySats: 15000,
      length: "8 bars",
      turnaround: "today",
      tags: ["Melody"],
      autoAccept: true,
      autoAcceptNames: ["edit.fast"],
      status: "open",
      createdAt: NOW - 6 * HOUR,
    },
    {
      id: "plate",
      posterId: "tail-note",
      posterName: "tail.note",
      brief: "print a plate on the lead vocal and bounce the wet stem only.",
      bountySats: 20000,
      length: "one chorus",
      turnaround: "today",
      tags: ["Vocal", "Reverb"],
      autoAccept: false,
      autoAcceptNames: [],
      status: "open",
      createdAt: NOW - 8 * HOUR,
    },
    {
      id: "sidechain",
      posterId: "pad-kick",
      posterName: "pad.kick",
      brief: "program hats and a snare pocket for this loop. kick stays. don't overfill it.",
      bountySats: 30000,
      length: "16 bars",
      turnaround: "today",
      tags: ["Beat", "Drums"],
      autoAccept: true,
      autoAcceptNames: ["duck.session"],
      status: "open",
      createdAt: NOW - 10 * HOUR,
    },
    {
      id: "match-eq",
      posterId: "ref-chorus",
      posterName: "ref.chorus",
      brief: "match-EQ my vocal to the reference I dropped in. one chorus, and send the curve if you can.",
      bountySats: 45000,
      length: "one chorus",
      turnaround: "this week",
      tags: ["EQ", "Vocal"],
      autoAccept: false,
      autoAcceptNames: [],
      status: "open",
      createdAt: NOW - 12 * HOUR,
    },
    {
      id: "acoustic-clicks",
      posterId: "fret-noise",
      posterName: "fret.noise",
      brief: "clean the clicks and fret squeak on this acoustic. leave the room in.",
      bountySats: 18000,
      length: "8 bars",
      turnaround: "today",
      tags: ["Acoustic", "Restore"],
      autoAccept: true,
      autoAcceptNames: ["foley.fix"],
      status: "open",
      createdAt: NOW - 14 * HOUR,
    },
    {
      id: "reel-master",
      posterId: "reel-cut",
      posterName: "reel.cut",
      brief: "master a 60-second reel to -14 LUFS. no extra width. Youlean should agree.",
      bountySats: 60000,
      length: "60 seconds",
      turnaround: "this week",
      tags: ["Master", "LUFS"],
      autoAccept: true,
      autoAcceptNames: ["youlean", "loudmax"],
      status: "open",
      createdAt: NOW - 16 * HOUR,
    },
    {
      id: "adlib-chop",
      posterId: "adlib-hook",
      posterName: "adlib.hook",
      brief: "chop this vocal adlib into a 2-bar hook. weird is welcome.",
      bountySats: 35000,
      length: "2 bars",
      turnaround: "today",
      tags: ["Chop", "Vocal"],
      autoAccept: false,
      autoAcceptNames: [],
      status: "open",
      createdAt: NOW - 20 * HOUR,
    },
    {
      id: "phase-fix",
      posterId: "double-mic",
      posterName: "double.mic",
      brief: "the two mics on this acoustic are out of phase. line them up and send both.",
      bountySats: 22000,
      length: "4 bars",
      turnaround: "done",
      tags: ["Phase", "Acoustic"],
      autoAccept: true,
      autoAcceptNames: ["phase.lock"],
      status: "filled",
      assigneeId: "phase-lock",
      assigneeName: "phase.lock",
      createdAt: NOW - 26 * HOUR,
    },
  ];
}

function seedThreads(): BoardThread[] {
  return [
    { id: "thread-lina", jobId: "drum-bus", workerId: "lina-vox", workerName: "lina.vox", status: "open" },
    { id: "thread-room", jobId: "drum-bus", workerId: "room-mode", workerName: "room.mode", status: "open" },
    { id: "thread-phase", jobId: "phase-fix", workerId: "phase-lock", workerName: "phase.lock", status: "accepted" },
  ];
}

function seedMessages(): BoardMessage[] {
  return [
    {
      id: "msg-lina",
      threadId: "thread-lina",
      authorId: "lina-vox",
      authorName: "lina.vox",
      body: "i can do the drum bus tonight. i'll keep the snare crack and just tuck the room.",
      createdAt: NOW - 90 * 60 * 1000,
    },
    {
      id: "msg-room",
      threadId: "thread-room",
      authorId: "room-mode",
      authorName: "room.mode",
      body: "down for a lighter touch. i reach for The Glue, not a limiter.",
      createdAt: NOW - 70 * 60 * 1000,
    },
    {
      id: "msg-phase",
      threadId: "thread-phase",
      authorId: "phase-lock",
      authorName: "phase.lock",
      body: "on the list, so I grabbed it. aligning the pair now.",
      createdAt: NOW - 24 * HOUR,
    },
  ];
}

function freshBoard() {
  return {
    jobs: seedJobs(),
    threads: seedThreads(),
    messages: seedMessages(),
    boardName: "",
  };
}

function uid(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-3)}`;
}

const AUDIO_DB = "plugin-party-job-audio";
const AUDIO_STORE = "clips";

function openAudioDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(AUDIO_DB, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(AUDIO_STORE)) req.result.createObjectStore(AUDIO_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function saveClip(id: string, audio: BoardAudio) {
  if (typeof indexedDB === "undefined") return;
  void openAudioDb().then(
    (db) =>
      new Promise<void>((resolve, reject) => {
        const tx = db.transaction(AUDIO_STORE, "readwrite");
        tx.objectStore(AUDIO_STORE).put(audio, id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      }),
  );
}

async function loadClip(id: string): Promise<BoardAudio | undefined> {
  if (typeof indexedDB === "undefined") return;
  const db = await openAudioDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(AUDIO_STORE, "readonly");
    const req = tx.objectStore(AUDIO_STORE).get(id);
    req.onsuccess = () => resolve(req.result as BoardAudio | undefined);
    req.onerror = () => reject(req.error);
  });
}

const MAX_SOUND_URL = Math.ceil(30 * 1024 * 1024 * 4 / 3) + 256;

function cleanAudio(audio?: BoardAudio): BoardAudio | undefined {
  if (!audio) return undefined;
  const name = audio.name.trim().slice(0, 80);
  if (!name || !audio.src.startsWith("data:audio/") || audio.src.length > MAX_SOUND_URL) return undefined;
  return { name, src: audio.src };
}

function messageFrom(threadId: string, actor: BoardActor, body: string, audio?: BoardAudio): BoardMessage | null {
  const text = body.trim().slice(0, 500);
  const sound = cleanAudio(audio);
  if (!text && !sound) return null;
  return {
    id: uid("msg"),
    threadId,
    authorId: actor.id,
    authorName: actor.name || "You",
    body: text,
    audio: sound,
    createdAt: Date.now(),
  };
}

interface JobBoardState {
  jobs: BoardJob[];
  threads: BoardThread[];
  messages: BoardMessage[];
  boardName: string;
  setBoardName: (name: string) => void;
  postJob: (actor: BoardActor, input: {
    brief: string;
    bountySats: number;
    length: string;
    turnaround: string;
    tags: string[];
    image?: string;
    hear?: JobHear;
    autoAccept: boolean;
    autoAcceptNames: string[];
  }) => void;
  setAccess: (jobId: string, actor: BoardActor, autoAccept: boolean, names: string[]) => void;
  sendMessage: (jobId: string, actor: BoardActor, body: string, audio?: BoardAudio) => string | null;
  reply: (threadId: string, actor: BoardActor, body: string, audio?: BoardAudio) => void;
  acceptThread: (threadId: string, actor: BoardActor) => void;
  declineThread: (threadId: string, actor: BoardActor) => void;
  claimJob: (jobId: string, actor: BoardActor, address: string) => void;
  setWorkerAddress: (jobId: string, actor: BoardActor, address: string) => void;
  markBountySent: (jobId: string, actor: BoardActor) => void;
  markBountyReceived: (jobId: string, actor: BoardActor) => void;
  reset: () => void;
}

export const useJobBoard = create<JobBoardState>()(
  persist(
    (set, get) => ({
      ...freshBoard(),
      setBoardName: (name) => set({ boardName: name.replace(/^@+/, "").slice(0, 24) }),
      postJob: (actor, input) => {
        const brief = input.brief.trim();
        if (!actor.id || brief.length < 8 || input.bountySats < 1000) return;
        const job: BoardJob = {
          id: uid("job"),
          posterId: actor.id,
          posterName: actor.name || "You",
          brief: brief.slice(0, 280),
          bountySats: Math.min(500000, Math.round(input.bountySats)),
          length: input.length.trim().slice(0, 32),
          turnaround: input.turnaround,
          tags: input.tags.slice(0, 4),
          image:
            input.image && input.image.startsWith("data:image/") && input.image.length <= 220000
              ? input.image
              : undefined,
          hear: cleanHear(input.hear),
          autoAccept: input.autoAccept && input.autoAcceptNames.length > 0,
          autoAcceptNames: input.autoAcceptNames,
          status: "open",
          createdAt: Date.now(),
        };
        set({ jobs: [job, ...get().jobs] });
        useParty.getState().awardJobGas(actor.id, `jobpost:${job.id}`);
        useParty.getState().recordStreak(actor.id);
      },
      setAccess: (jobId, actor, autoAccept, names) => {
        set({
          jobs: get().jobs.map((job) => {
            if (job.id !== jobId || !ownsJob(job, actor.id) || job.status !== "open") return job;
            return { ...job, autoAccept: autoAccept && names.length > 0, autoAcceptNames: names };
          }),
        });
      },
      sendMessage: (jobId, actor, body, audio) => {
        const job = get().jobs.find((item) => item.id === jobId);
        if (!job || !actor.id || ownsJob(job, actor.id) || job.status !== "open") return null;
        const existing = get().threads.find((thread) => thread.jobId === jobId && thread.workerId === actor.id);
        const threadId = existing?.id ?? uid("thread");
        const message = messageFrom(threadId, actor, body, audio);
        if (!message) return null;
        set({
          threads: existing
            ? get().threads
            : [
                ...get().threads,
                { id: threadId, jobId, workerId: actor.id, workerName: actor.name || "You", status: "open" },
              ],
          messages: [...get().messages, message],
        });
        if (message.audio) saveClip(message.id, message.audio);
        return threadId;
      },
      reply: (threadId, actor, body, audio) => {
        const thread = get().threads.find((item) => item.id === threadId);
        const job = thread ? get().jobs.find((item) => item.id === thread.jobId) : undefined;
        if (!thread || !job || !ownsJob(job, actor.id)) return;
        const message = messageFrom(threadId, actor, body, audio);
        if (!message) return;
        set({ messages: [...get().messages, message] });
        if (message.audio) saveClip(message.id, message.audio);
      },
      acceptThread: (threadId, actor) => {
        const thread = get().threads.find((item) => item.id === threadId);
        const job = thread ? get().jobs.find((item) => item.id === thread.jobId) : undefined;
        if (!thread || !job || !ownsJob(job, actor.id) || job.status !== "open" || thread.status === "accepted") return;
        const note: BoardMessage = {
          id: uid("msg"),
          threadId,
          authorId: actor.id,
          authorName: actor.name || job.posterName,
          body: "You're on it. Send the pass, then I'll pay the bounty.",
          createdAt: Date.now(),
        };
        set({
          jobs: get().jobs.map((item) =>
            item.id === job.id
              ? { ...item, status: "filled", assigneeId: thread.workerId, assigneeName: thread.workerName }
              : item,
          ),
          threads: get().threads.map((item) => (item.id === threadId ? { ...item, status: "accepted" } : item)),
          messages: [...get().messages, note],
        });
        useParty.getState().awardJobGas(thread.workerId, `jobaccept:${job.id}`);
        useParty.getState().recordStreak(actor.id);
        useParty.getState().recordStreak(thread.workerId);
      },
      declineThread: (threadId, actor) => {
        const thread = get().threads.find((item) => item.id === threadId);
        const job = thread ? get().jobs.find((item) => item.id === thread.jobId) : undefined;
        if (!thread || !job || !ownsJob(job, actor.id) || thread.status !== "open") return;
        set({
          threads: get().threads.map((item) => (item.id === threadId ? { ...item, status: "declined" } : item)),
          messages: [
            ...get().messages,
            {
              id: uid("msg"),
              threadId,
              authorId: actor.id,
              authorName: actor.name || job.posterName,
              body: "Not this time.",
              createdAt: Date.now(),
            },
          ],
        });
      },
      claimJob: (jobId, actor, address) => {
        const job = get().jobs.find((item) => item.id === jobId);
        if (!job || job.status !== "open" || ownsJob(job, actor.id) || !onAutoList(job, actor.name)) return;
        const existing = get().threads.find((thread) => thread.jobId === jobId && thread.workerId === actor.id);
        const threadId = existing?.id ?? uid("thread");
        const cleanAddress = address.trim().slice(0, 120);
        set({
          jobs: get().jobs.map((item) =>
            item.id === jobId
              ? {
                  ...item,
                  status: "filled",
                  assigneeId: actor.id,
                  assigneeName: actor.name,
                  workerAddress: cleanAddress || item.workerAddress,
                }
              : item,
          ),
          threads: existing
            ? get().threads.map((thread) => (thread.id === existing.id ? { ...thread, status: "accepted" } : thread))
            : [
                ...get().threads,
                {
                  id: threadId,
                  jobId,
                  workerId: actor.id,
                  workerName: actor.name,
                  status: "accepted" as const,
                },
              ],
          messages: [
            ...get().messages,
            {
              id: uid("msg"),
              threadId,
              authorId: actor.id,
              authorName: actor.name,
              body: "Accepted. I'll do the pass.",
              createdAt: Date.now(),
            },
          ],
        });
        useParty.getState().awardJobGas(actor.id, `jobaccept:${jobId}`);
        useParty.getState().recordStreak(actor.id);
      },
      setWorkerAddress: (jobId, actor, address) => {
        set({
          jobs: get().jobs.map((job) => {
            if (job.id !== jobId || job.assigneeId !== actor.id) return job;
            return { ...job, workerAddress: address.trim().slice(0, 120) };
          }),
        });
      },
      markBountySent: (jobId, actor) => {
        set({
          jobs: get().jobs.map((job) => {
            if (job.id !== jobId || !ownsJob(job, actor.id) || job.status !== "filled") return job;
            return { ...job, bountySent: true };
          }),
        });
      },
      markBountyReceived: (jobId, actor) => {
        set({
          jobs: get().jobs.map((job) => {
            if (job.id !== jobId || job.assigneeId !== actor.id) return job;
            return { ...job, bountyReceived: true };
          }),
        });
        useParty.getState().recordStreak(actor.id);
      },
      reset: () => set(freshBoard()),
    }),
    {
      name: "plugin-party-jobs-v2",
      skipHydration: true,
      partialize: (state) => ({
        ...state,
        messages: state.messages.map((message) =>
          message.audio ? { ...message, audio: { name: message.audio.name, src: "" } } : message,
        ),
      }),
      onRehydrateStorage: () => (state) => {
        if (!state) return;
        const pending = state.messages.filter((message) => message.audio && !message.audio.src);
        if (pending.length === 0) return;
        void Promise.all(
          pending.map(async (message) => {
            const clip = await loadClip(message.id).catch(() => undefined);
            return clip?.src ? { ...message, audio: clip } : message;
          }),
        ).then((loaded) => {
          const byId = new Map(loaded.map((message) => [message.id, message]));
          useJobBoard.setState({
            messages: useJobBoard.getState().messages.map((message) => byId.get(message.id) ?? message),
          });
        });
      },
    },
  ),
);
