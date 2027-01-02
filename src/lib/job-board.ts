import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { currentBtcUsd, ensureBtcRate, satsFromUsdAt, usdFromSats } from "./btc-rate";
import { isTransportError } from "./save-error";
import { fetchBoard, removeJob, saveJob, saveMessage, saveThread } from "./jobs-remote";
import { notifyAutoAccept, pushNotices } from "./notifications";
import { isAccountId } from "./remote";
import { useParty } from "./store";

export type JobStatus = "open" | "filled";
export type ThreadStatus = "open" | "accepted" | "declined";

export interface BoardJob {
  id: string;
  posterId: string;
  posterName: string;
  /** The ask, also what older posts stored as the whole brief. */
  brief: string;
  problem: string;
  work: string;
  done: string;
  bountySats: number;
  length: string;
  turnaround: string;
  tags: string[];
  /** Optional screenshot, stored as a compressed data URL. */
  image?: string;
  /** A link or uploaded sound so people can hear the part. */
  hear?: JobHear;
  /** Project files. The path is private until the poster approves a worker. */
  files?: JobPack;
  autoAccept: boolean;
  autoAcceptNames: string[];
  status: JobStatus;
  assigneeId?: string;
  assigneeName?: string;
  workerAddress?: string;
  bountySent?: boolean;
  bountyReceived?: boolean;
  /** Either party said the pass is finished. */
  completed?: boolean;
  /** Hidden by the poster. Kept out of the board. */
  deleted?: boolean;
  createdAt: number;
}

export interface JobPack {
  name: string;
  path: string;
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

const SAMPLE_JOB_IDS = new Set([
  "vocal-4",
  "drum-bus",
  "bass-di",
  "harmonies",
  "cold-open",
  "plate",
  "sidechain",
  "match-eq",
  "acoustic-clicks",
  "reel-master",
  "adlib-chop",
  "phase-fix",
]);
const SAMPLE_POSTER_IDS = new Set([
  "me",
  "mira",
  "low-lane",
  "stack-s",
  "roomtone",
  "tail-note",
  "pad-kick",
  "ref-chorus",
  "fret-noise",
  "reel-cut",
  "adlib-hook",
  "double-mic",
]);

export function ownsJob(job: BoardJob, actorId: string): boolean {
  return Boolean(actorId) && actorId !== "me" && job.posterId === actorId;
}

function isSampleJob(job: BoardJob): boolean {
  return SAMPLE_JOB_IDS.has(job.id) || job.posterId === "me" || SAMPLE_POSTER_IDS.has(job.posterId);
}

function stripSamples(state: { jobs?: BoardJob[]; threads?: BoardThread[]; messages?: BoardMessage[] }) {
  const jobs = (state.jobs ?? []).filter((job) => !isSampleJob(job));
  const jobIds = new Set(jobs.map((job) => job.id));
  const threads = (state.threads ?? []).filter((thread) => jobIds.has(thread.jobId));
  const threadIds = new Set(threads.map((thread) => thread.id));
  const messages = (state.messages ?? []).filter((message) => threadIds.has(message.threadId));
  return { jobs, threads, messages };
}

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

/** USD per bitcoin. Live when a price fetch has succeeded, otherwise the 26 Dec 2026 fallback. */
export function satsFromUsd(usd: number): number {
  void ensureBtcRate();
  return satsFromUsdAt(usd, currentBtcUsd());
}

export function usdAmount(sats: number): number {
  void ensureBtcRate();
  return usdFromSats(sats, currentBtcUsd());
}

export function formatUsd(sats: number): string {
  void ensureBtcRate();
  const usd = usdFromSats(sats, currentBtcUsd());
  return usd.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function formatBounty(sats: number): string {
  return `${formatSats(sats)} / ${formatUsd(sats)}`;
}

export function cleanPack(files: JobPack | undefined): JobPack | undefined {
  if (!files) return undefined;
  const name = files.name.trim().slice(0, 80);
  const path = files.path.trim();
  if (!name || !/^[^/]+\/[^/]+\.zip$/.test(path)) return undefined;
  return { name, path };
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

function freshBoard() {
  return {
    jobs: [] as BoardJob[],
    threads: [] as BoardThread[],
    messages: [] as BoardMessage[],
    boardName: "",
    deletedIds: [] as string[],
  };
}

export function keepLocalClaim(local: BoardJob, remote: BoardJob): BoardJob {
  const claimed = local.status === "filled" && remote.status === "open" && Boolean(local.assigneeId);
  const sameWorker = !remote.assigneeId || local.assigneeId === remote.assigneeId;
  const finished = Boolean(local.completed) && !remote.completed && sameWorker;
  const received = Boolean(local.bountyReceived) && !remote.bountyReceived && local.assigneeId === remote.assigneeId;
  if (!claimed && !finished && !received) return remote;
  if (claimed) {
    return {
      ...remote,
      status: "filled",
      assigneeId: local.assigneeId,
      assigneeName: local.assigneeName,
      workerAddress: local.workerAddress ?? remote.workerAddress,
      completed: Boolean(local.completed || remote.completed),
      bountyReceived: Boolean(local.bountyReceived || remote.bountyReceived),
    };
  }
  return {
    ...remote,
    completed: Boolean(local.completed || remote.completed),
    bountyReceived: Boolean(local.bountyReceived || remote.bountyReceived),
  };
}

function noteError(error: string | null) {
  if (!error || isTransportError(error)) return;
  useJobBoard.setState({ syncError: error });
}

function pushJob(job: BoardJob | undefined) {
  if (!job || !isAccountId(job.posterId)) return;
  void saveJob(job).then(noteError);
}

function pushThread(thread: BoardThread | undefined) {
  if (!thread || !isAccountId(thread.workerId)) return;
  void saveThread(thread).then(noteError);
}

function pushMessage(message: BoardMessage | undefined) {
  if (!message || !isAccountId(message.authorId)) return;
  void saveMessage(message).then(noteError);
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
  const text = body.trim().slice(0, 2000);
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
  deletedIds: string[];
  syncError: string;
  setBoardName: (name: string) => void;
  syncBoard: () => Promise<void>;
  postJob: (actor: BoardActor, input: {
    problem: string;
    work: string;
    done: string;
    bountySats: number;
    length: string;
    turnaround: string;
    tags: string[];
    image?: string;
    hear?: JobHear;
    files?: JobPack;
    autoAccept: boolean;
    autoAcceptNames: string[];
  }) => void;
  updateJob: (actor: BoardActor, jobId: string, input: {
    problem: string;
    work: string;
    done: string;
    bountySats: number;
    length: string;
    turnaround: string;
    tags: string[];
    image?: string;
    hear?: JobHear;
    files?: JobPack;
    autoAccept: boolean;
    autoAcceptNames: string[];
  }) => void;
  deleteJob: (actor: BoardActor, jobId: string) => Promise<string | null>;
  setAccess: (jobId: string, actor: BoardActor, autoAccept: boolean, names: string[]) => void;
  sendMessage: (jobId: string, actor: BoardActor, body: string, audio?: BoardAudio) => string | null;
  reply: (threadId: string, actor: BoardActor, body: string, audio?: BoardAudio) => void;
  acceptThread: (threadId: string, actor: BoardActor) => void;
  declineThread: (threadId: string, actor: BoardActor) => void;
  claimJob: (jobId: string, actor: BoardActor, address: string) => void;
  setWorkerAddress: (jobId: string, actor: BoardActor, address: string) => void;
  markBountySent: (jobId: string, actor: BoardActor) => void;
  markBountyReceived: (jobId: string, actor: BoardActor) => void;
  markComplete: (jobId: string, actor: BoardActor) => void;
  reset: () => void;
}

export const useJobBoard = create<JobBoardState>()(
  persist(
    (set, get) => ({
      ...freshBoard(),
      syncError: "",
      setBoardName: (name) => set({ boardName: name.replace(/^@+/, "").slice(0, 24) }),
      syncBoard: async () => {
        const remote = await fetchBoard();
        if ("error" in remote) {
          if (isTransportError(remote.error)) {
            if (isTransportError(get().syncError)) set({ syncError: "" });
            return;
          }
          set({ syncError: remote.error });
          return;
        }
        const local = get();
        const deletedIds = local.deletedIds ?? [];
        const hidden = new Set(deletedIds);
        const remoteVisible = remote.jobs.filter((job) => !job.deleted && !hidden.has(job.id));
        const mergedRemote = remoteVisible.map((job) => {
          const localJob = local.jobs.find((item) => item.id === job.id);
          if (!localJob) return job;
          const kept = keepLocalClaim(localJob, job);
          if (kept !== job) void saveJob(kept).then(noteError);
          return kept;
        });
        for (const job of remote.jobs) {
          if (hidden.has(job.id) && !job.deleted) void saveJob({ ...job, deleted: true }).then(noteError);
        }
        const confirmed = new Set(remote.jobs.filter((job) => job.deleted).map((job) => job.id));
        const remoteJobIds = new Set(mergedRemote.map((job) => job.id));
        const remoteThreadIds = new Set(remote.threads.map((thread) => thread.id));
        const remoteMessageIds = new Set(remote.messages.map((message) => message.id));
        const localJobs = local.jobs.filter((job) => isAccountId(job.posterId) && !remoteJobIds.has(job.id));
        const localThreads = local.threads.filter((thread) => isAccountId(thread.workerId) && !remoteThreadIds.has(thread.id));
        const localMessages = local.messages.filter((message) => isAccountId(message.authorId) && !remoteMessageIds.has(message.id));
        await Promise.all([
          ...localJobs.map((job) => saveJob(job).then(noteError)),
          ...localThreads.map((thread) => saveThread(thread).then(noteError)),
          ...localMessages.map((message) => saveMessage(message).then(noteError)),
        ]);
        const audioById = new Map(local.messages.filter((message) => message.audio?.src).map((message) => [message.id, message.audio]));
        set({
          syncError: "",
          deletedIds: deletedIds.filter((id) => !confirmed.has(id)),
          jobs: [...localJobs, ...mergedRemote].sort((a, b) => b.createdAt - a.createdAt),
          threads: [...localThreads, ...remote.threads],
          messages: [...localMessages, ...remote.messages].map((message) =>
            message.audio?.src ? message : { ...message, audio: audioById.get(message.id) },
          ),
        });
      },
      postJob: (actor, input) => {
        const problem = input.problem.trim();
        const work = input.work.trim();
        const done = input.done.trim();
        if (!actor.id || problem.length < 8 || work.length < 8 || done.length < 8 || input.bountySats < 1000) return;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(input.turnaround)) return;
        const job: BoardJob = {
          id: uid("job"),
          posterId: actor.id,
          posterName: actor.name || "You",
          brief: problem.slice(0, 400),
          problem: problem.slice(0, 400),
          work: work.slice(0, 400),
          done: done.slice(0, 400),
          bountySats: Math.min(500000, Math.round(input.bountySats)),
          length: input.length.trim().slice(0, 32),
          turnaround: input.turnaround,
          tags: input.tags.slice(0, 4),
          image:
            input.image && input.image.startsWith("data:image/") && input.image.length <= 220000
              ? input.image
              : undefined,
          hear: cleanHear(input.hear),
          files: cleanPack(input.files),
          autoAccept: input.autoAccept && input.autoAcceptNames.length > 0,
          autoAcceptNames: input.autoAcceptNames,
          status: "open",
          createdAt: Date.now(),
        };
        set({ jobs: [job, ...get().jobs], syncError: "" });
        pushJob(job);
        void notifyAutoAccept(actor.id, job.id, [], job.autoAccept ? job.autoAcceptNames : []);
        useParty.getState().awardJobGas(actor.id, `jobpost:${job.id}`);
        useParty.getState().recordStreak(actor.id);
      },
      updateJob: (actor, jobId, input) => {
        const current = get().jobs.find((job) => job.id === jobId);
        const problem = input.problem.trim();
        const work = input.work.trim();
        const done = input.done.trim();
        if (!current || !ownsJob(current, actor.id)) return;
        if (problem.length < 8 || work.length < 8 || done.length < 8 || input.bountySats < 1000) return;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(input.turnaround)) return;
        const previous = current.autoAccept ? current.autoAcceptNames : [];
        const next: BoardJob = {
          ...current,
          posterName: actor.name || current.posterName,
          brief: problem.slice(0, 400),
          problem: problem.slice(0, 400),
          work: work.slice(0, 400),
          done: done.slice(0, 400),
          bountySats: Math.min(500000, Math.round(input.bountySats)),
          length: input.length.trim().slice(0, 32),
          turnaround: input.turnaround,
          tags: input.tags.slice(0, 4),
          image:
            input.image && input.image.startsWith("data:image/") && input.image.length <= 220000
              ? input.image
              : undefined,
          hear: cleanHear(input.hear),
          files: cleanPack(input.files),
          autoAccept: input.autoAccept && input.autoAcceptNames.length > 0,
          autoAcceptNames: input.autoAcceptNames,
        };
        set({ jobs: get().jobs.map((job) => (job.id === jobId ? next : job)) });
        pushJob(next);
        void notifyAutoAccept(actor.id, jobId, previous, next.autoAccept ? next.autoAcceptNames : []);
      },
      deleteJob: async (actor, jobId) => {
        const current = get().jobs.find((job) => job.id === jobId);
        if (!current || !ownsJob(current, actor.id)) return "That job is not yours.";
        const threadIds = new Set(get().threads.filter((thread) => thread.jobId === jobId).map((thread) => thread.id));
        set({
          syncError: "",
          deletedIds: [...new Set([...(get().deletedIds ?? []), jobId])],
          jobs: get().jobs.filter((job) => job.id !== jobId),
          threads: get().threads.filter((thread) => thread.jobId !== jobId),
          messages: get().messages.filter((message) => !threadIds.has(message.threadId)),
        });
        const error = await removeJob(current);
        if (error && !isTransportError(error)) set({ syncError: error });
        return null;
      },
      setAccess: (jobId, actor, autoAccept, names) => {
        const current = get().jobs.find((job) => job.id === jobId);
        const previous = current?.autoAccept ? current.autoAcceptNames : [];
        const nextNames = autoAccept && names.length > 0 ? names : [];
        set({
          jobs: get().jobs.map((job) => {
            if (job.id !== jobId || !ownsJob(job, actor.id) || job.status !== "open") return job;
            return { ...job, autoAccept: autoAccept && names.length > 0, autoAcceptNames: names };
          }),
        });
        const next = get().jobs.find((job) => job.id === jobId);
        pushJob(next);
        if (current && next && ownsJob(current, actor.id) && current.status === "open") {
          void notifyAutoAccept(actor.id, jobId, previous, next.autoAccept ? nextNames : []);
        }
      },
      sendMessage: (jobId, actor, body, audio) => {
        const job = get().jobs.find((item) => item.id === jobId);
        if (!job || !actor.id || ownsJob(job, actor.id) || job.status !== "open") return null;
        const existing = get().threads.find((thread) => thread.jobId === jobId && thread.workerId === actor.id);
        const threadId = existing?.id ?? uid("thread");
        const message = messageFrom(threadId, actor, body, audio);
        if (!message) return null;
        const thread = existing ?? { id: threadId, jobId, workerId: actor.id, workerName: actor.name || "You", status: "open" as const };
        set({
          threads: existing ? get().threads : [...get().threads, thread],
          messages: [...get().messages, message],
        });
        if (message.audio) saveClip(message.id, message.audio);
        if (!existing) pushThread(thread);
        pushMessage(message);
        void pushNotices([{ userId: job.posterId, actorId: actor.id, kind: "job_message", targetId: job.id }]);
        return threadId;
      },
      reply: (threadId, actor, body, audio) => {
        const thread = get().threads.find((item) => item.id === threadId);
        const job = thread ? get().jobs.find((item) => item.id === thread.jobId) : undefined;
        if (!thread || !job) return;
        const party = ownsJob(job, actor.id) || thread.workerId === actor.id;
        if (!party) return;
        const message = messageFrom(threadId, actor, body, audio);
        if (!message) return;
        set({ messages: [...get().messages, message] });
        if (message.audio) saveClip(message.id, message.audio);
        pushMessage(message);
        const other = ownsJob(job, actor.id) ? thread.workerId : job.posterId;
        if (other) void pushNotices([{ userId: other, actorId: actor.id, kind: "job_message", targetId: job.id }]);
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
        pushJob(get().jobs.find((item) => item.id === job.id));
        pushThread(get().threads.find((item) => item.id === threadId));
        pushMessage(note);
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
        pushThread(get().threads.find((item) => item.id === threadId));
        pushMessage(get().messages.at(-1));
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
        void pushNotices([{ userId: job.posterId, actorId: actor.id, kind: "job_auto_accepted", targetId: job.id }]);
        pushJob(get().jobs.find((item) => item.id === jobId));
        pushThread(get().threads.find((item) => item.id === threadId));
        pushMessage(get().messages.at(-1));
      },
      setWorkerAddress: (jobId, actor, address) => {
        set({
          jobs: get().jobs.map((job) => {
            if (job.id !== jobId || job.assigneeId !== actor.id) return job;
            return { ...job, workerAddress: address.trim().slice(0, 120) };
          }),
        });
        pushJob(get().jobs.find((item) => item.id === jobId));
      },
      markBountySent: (jobId, actor) => {
        const job = get().jobs.find((item) => item.id === jobId);
        if (!job || !ownsJob(job, actor.id) || job.status !== "filled" || job.bountySent) return;
        set({
          jobs: get().jobs.map((item) => (item.id === jobId ? { ...item, bountySent: true } : item)),
        });
        pushJob(get().jobs.find((item) => item.id === jobId));
        if (job.assigneeId) void pushNotices([{ userId: job.assigneeId, actorId: actor.id, kind: "bounty_paid", targetId: job.id }]);
      },
      markBountyReceived: (jobId, actor) => {
        set({
          jobs: get().jobs.map((job) => {
            if (job.id !== jobId || job.assigneeId !== actor.id) return job;
            return { ...job, bountyReceived: true };
          }),
        });
        useParty.getState().recordStreak(actor.id);
        pushJob(get().jobs.find((item) => item.id === jobId));
      },
      markComplete: (jobId, actor) => {
        const job = get().jobs.find((item) => item.id === jobId);
        if (!job || job.completed || job.status !== "filled") return;
        const party = ownsJob(job, actor.id) || job.assigneeId === actor.id;
        if (!party) return;
        const other = actor.id === job.posterId ? job.assigneeId : job.posterId;
        set({
          jobs: get().jobs.map((item) => (item.id === jobId ? { ...item, completed: true } : item)),
        });
        pushJob(get().jobs.find((item) => item.id === jobId));
        if (other) void pushNotices([{ userId: other, actorId: actor.id, kind: "job_completed", targetId: job.id }]);
      },
      reset: () => set(freshBoard()),
    }),
    {
      name: "plugin-party-jobs-v3",
      skipHydration: true,
      storage: createJSONStorage(() => ({
        getItem: (name) => {
          if (typeof localStorage === "undefined") return null;
          const current = localStorage.getItem(name);
          const raw = current ?? localStorage.getItem("plugin-party-jobs-v2");
          if (!raw) return null;
          try {
            const parsed = JSON.parse(raw) as { state?: { jobs?: BoardJob[]; threads?: BoardThread[]; messages?: BoardMessage[]; boardName?: string } };
            const cleaned = stripSamples(parsed.state ?? {});
            const next = JSON.stringify({ ...parsed, state: { ...parsed.state, ...cleaned } });
            if (!current || next !== raw) localStorage.setItem(name, next);
            return next;
          } catch {
            return raw;
          }
        },
        setItem: (name, value) => {
          if (typeof localStorage === "undefined") return;
          localStorage.setItem(name, value);
        },
        removeItem: (name) => {
          if (typeof localStorage === "undefined") return;
          localStorage.removeItem(name);
        },
      })),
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
