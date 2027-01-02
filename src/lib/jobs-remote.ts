import type { BoardJob, BoardMessage, BoardThread, JobHear, JobPack } from "@/lib/job-board";
import { isAccountId } from "@/lib/remote";
import { isTransportError, producerSaveError } from "@/lib/save-error";
import { supabase } from "@/lib/supabase";

interface JobRow {
  id: string;
  poster_id: string;
  poster_name: string;
  brief: string;
  bounty_sats: number;
  length: string;
  turnaround: string;
  tags: string[] | null;
  image: string | null;
  hear: JobHear | null;
  auto_accept: boolean;
  auto_accept_names: string[] | null;
  status: "open" | "filled";
  assignee_id: string | null;
  assignee_name: string | null;
  worker_address: string | null;
  bounty_sent: boolean;
  bounty_received: boolean;
  created_at: string;
}

interface ThreadRow {
  id: string;
  job_id: string;
  worker_id: string;
  worker_name: string;
  status: "open" | "accepted" | "declined";
}

interface MessageRow {
  id: string;
  thread_id: string;
  author_id: string;
  author_name: string;
  body: string;
  created_at: string;
}

function cleanStoredPack(files: JobPack | null | undefined): JobPack | undefined {
  if (!files) return undefined;
  const name = files.name?.trim().slice(0, 80) ?? "";
  const path = files.path?.trim() ?? "";
  if (!name || !/^[^/]+\/[^/]+\.zip$/.test(path)) return undefined;
  return { name, path };
}

function cleanHear(hear: JobHear | null | undefined): JobHear | undefined {
  if (!hear) return undefined;
  const title = hear.title?.trim().slice(0, 80) || "Sound";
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

function packJobBrief(job: { brief: string; problem?: string; work?: string; done?: string; files?: JobPack; deleted?: boolean; completed?: boolean }): string {
  const problem = (job.problem || job.brief).trim();
  const work = job.work?.trim() ?? "";
  const done = job.done?.trim() ?? "";
  const files = cleanStoredPack(job.files);
  if (!work && !done && !files && !job.deleted && !job.completed) return problem;
  return JSON.stringify({ v: 1, problem, work, done, files, deleted: job.deleted || undefined, completed: job.completed || undefined });
}

function readJobBrief(brief: string): { problem: string; work: string; done: string; files?: JobPack; deleted?: boolean; completed?: boolean } {
  if (brief.startsWith("{")) {
    try {
      const parsed = JSON.parse(brief) as { v?: number; problem?: string; work?: string; done?: string; files?: JobPack; deleted?: boolean; completed?: boolean };
      if (parsed.v === 1 && typeof parsed.problem === "string") {
        return {
          problem: parsed.problem,
          work: parsed.work ?? "",
          done: parsed.done ?? "",
          files: cleanStoredPack(parsed.files),
          deleted: parsed.deleted === true,
          completed: parsed.completed === true,
        };
      }
    } catch {
      // A plain brief from before jobs had three parts.
    }
  }
  return { problem: brief, work: "", done: "" };
}

function stamp(value: string): number {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : Date.now();
}

function missingTable(message: string | undefined): boolean {
  return /schema cache|does not exist|Could not find the table/i.test(message ?? "");
}

export function jobRow(job: BoardJob) {
  return {
    id: job.id,
    poster_id: job.posterId,
    poster_name: job.posterName,
    brief: packJobBrief(job),
    bounty_sats: job.bountySats,
    length: job.length,
    turnaround: job.turnaround,
    tags: job.tags,
    image: job.image ?? null,
    hear: cleanHear(job.hear) ?? null,
    auto_accept: job.autoAccept,
    auto_accept_names: job.autoAcceptNames,
    status: job.status,
    assignee_id: job.assigneeId && isAccountId(job.assigneeId) ? job.assigneeId : null,
    assignee_name: job.assigneeName ?? null,
    worker_address: job.workerAddress ?? null,
    bounty_sent: Boolean(job.bountySent),
    bounty_received: Boolean(job.bountyReceived),
    created_at: new Date(job.createdAt).toISOString(),
  };
}

function fromJob(row: JobRow): BoardJob {
  const ask = readJobBrief(row.brief);
  return {
    id: row.id,
    posterId: row.poster_id,
    posterName: row.poster_name,
    brief: ask.problem,
    problem: ask.problem,
    work: ask.work,
    done: ask.done,
    bountySats: row.bounty_sats,
    length: row.length,
    turnaround: row.turnaround,
    tags: row.tags ?? [],
    image: row.image ?? undefined,
    hear: cleanHear(row.hear),
    files: ask.files,
    autoAccept: row.auto_accept,
    autoAcceptNames: row.auto_accept_names ?? [],
    status: row.status,
    assigneeId: row.assignee_id ?? undefined,
    assigneeName: row.assignee_name ?? undefined,
    workerAddress: row.worker_address ?? undefined,
    bountySent: row.bounty_sent,
    bountyReceived: row.bounty_received,
    completed: ask.completed,
    deleted: ask.deleted,
    createdAt: stamp(row.created_at),
  };
}

function denied(message: string | undefined): boolean {
  return /permission denied|42501/i.test(message ?? "");
}

export async function fetchBoard(): Promise<
  { jobs: BoardJob[]; threads: BoardThread[]; messages: BoardMessage[] } | { error: string }
> {
  const [jobs, threads, messages] = await Promise.all([
    supabase.from("jobs").select("*").order("created_at", { ascending: false }),
    supabase.from("job_threads").select("*"),
    supabase.from("job_messages").select("*").order("created_at", { ascending: true }),
  ]);
  if (jobs.error) {
    return {
      error: missingTable(jobs.error.message)
        ? "Job tables are not on the server yet. Run supabase/jobs.sql in the Supabase SQL editor."
        : jobs.error.message,
    };
  }
  // A guest is not allowed to read a conversation. The board itself still loads.
  if (threads.error && !denied(threads.error.message)) return { error: threads.error.message };
  if (messages.error && !denied(messages.error.message)) return { error: messages.error.message };
  return {
    jobs: ((jobs.data ?? []) as JobRow[]).map(fromJob),
    threads: ((threads.data ?? []) as ThreadRow[]).map((row) => ({
      id: row.id,
      jobId: row.job_id,
      workerId: row.worker_id,
      workerName: row.worker_name,
      status: row.status,
    })),
    messages: ((messages.data ?? []) as MessageRow[]).map((row) => ({
      id: row.id,
      threadId: row.thread_id,
      authorId: row.author_id,
      authorName: row.author_name,
      body: row.body,
      createdAt: stamp(row.created_at),
    })),
  };
}

function reported(message: string | undefined): string {
  // Leave a dropped connection recognizable. The board hides it on purpose.
  if (isTransportError(message)) return message ?? "";
  if (missingTable(message)) return "Job tables are not on the server yet. Run supabase/jobs.sql in the Supabase SQL editor.";
  return producerSaveError(message);
}

export async function removeJob(job: BoardJob): Promise<string | null> {
  return saveJob({ ...job, deleted: true });
}

export async function saveJob(job: BoardJob): Promise<string | null> {
  if (!isAccountId(job.posterId)) return "Sign in again.";
  const row = jobRow(job);
  const { data } = await supabase.auth.getSession();
  const uid = data.session?.user?.id ?? "";
  if (!uid) return "Sign in again.";
  // Upsert is an insert first. Only the poster may insert, so a worker's accept was rejected and the next refresh put the job back to open.
  if (uid !== job.posterId) {
    const saved = await supabase
      .from("jobs")
      .update({
        status: row.status,
        assignee_id: row.assignee_id,
        assignee_name: row.assignee_name,
        worker_address: row.worker_address,
        bounty_received: row.bounty_received,
        brief: row.brief,
      })
      .eq("id", job.id)
      .select("id");
    if (saved.error) return reported(saved.error.message);
    if (!saved.data?.length) return "That change didn't save. Try again.";
    return null;
  }
  const saved = await supabase.from("jobs").upsert(row, { onConflict: "id" });
  if (!saved.error) return null;
  return reported(saved.error.message);
}

export async function saveThread(thread: BoardThread): Promise<string | null> {
  if (!isAccountId(thread.workerId)) return "Sign in again.";
  const saved = await supabase.from("job_threads").upsert(
    {
      id: thread.id,
      job_id: thread.jobId,
      worker_id: thread.workerId,
      worker_name: thread.workerName,
      status: thread.status,
    },
    { onConflict: "id" },
  );
  return saved.error ? reported(saved.error.message) : null;
}

export async function saveMessage(message: BoardMessage): Promise<string | null> {
  if (!isAccountId(message.authorId) || !message.body.trim()) return null;
  const saved = await supabase.from("job_messages").upsert(
    {
      id: message.id,
      thread_id: message.threadId,
      author_id: message.authorId,
      author_name: message.authorName,
      body: message.body.trim().slice(0, 2000),
      created_at: new Date(message.createdAt).toISOString(),
    },
    { onConflict: "id" },
  );
  return saved.error ? reported(saved.error.message) : null;
}
