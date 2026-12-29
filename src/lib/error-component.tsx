import { useEffect, useState } from "react";
import type { ErrorComponentProps } from "@tanstack/react-router";
import { TriangleAlert } from "lucide-react";

const FALLBACK_MESSAGE = "An unexpected error occurred. Try reloading the page.";
const RELOAD_KEY = "plugin-party-chunk-reload";
const MAX_RELOADS = 3;

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === "string" && error) return error;
  return FALLBACK_MESSAGE;
}

function staleChunk(error: unknown): boolean {
  return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(
    errorMessage(error),
  );
}

function reloadDocument() {
  window.location.reload();
}

export function AppErrorComponent({ error }: ErrorComponentProps) {
  const message = errorMessage(error);
  const chunkMiss = staleChunk(error);
  const [gaveUp, setGaveUp] = useState(false);

  useEffect(() => {
    if (!chunkMiss || typeof window === "undefined") return;
    const raw = sessionStorage.getItem(RELOAD_KEY) ?? "";
    const [count, at] = raw.split(":").map(Number);
    const attempts = Number.isFinite(at) && Date.now() - at < 20000 ? count : 0;
    if (attempts >= MAX_RELOADS) {
      setGaveUp(true);
      return;
    }
    sessionStorage.setItem(RELOAD_KEY, `${attempts + 1}:${Date.now()}`);
    const timer = window.setTimeout(() => window.location.reload(), attempts === 0 ? 0 : 600);
    return () => window.clearTimeout(timer);
  }, [chunkMiss]);

  useEffect(() => {
    if (chunkMiss || typeof window === "undefined") return;
    sessionStorage.removeItem(RELOAD_KEY);
  }, [chunkMiss]);

  if (chunkMiss && !gaveUp) {
    return (
      <main className="grid min-h-screen place-items-center bg-bg px-6 text-center text-fg">
        <p className="text-sm text-muted">Updating the page…</p>
      </main>
    );
  }

  return (
    <main
      className={
        "flex min-h-screen flex-col items-center justify-center gap-3 px-6 text-center " +
        "bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-50"
      }
    >
      <span className="text-red-500" aria-hidden="true">
        <TriangleAlert className="size-10" strokeWidth={2} />
      </span>
      <h1 className="text-lg font-semibold">{chunkMiss ? "This page is out of date" : "Something went wrong"}</h1>
      <p className="max-w-md text-sm break-words text-zinc-500 dark:text-zinc-400">
        {chunkMiss ? "A newer version was published. Reload to open it." : message}
      </p>
      <button
        type="button"
        onClick={() => {
          sessionStorage.removeItem(RELOAD_KEY);
          reloadDocument();
        }}
        className="mt-2 border border-zinc-300 bg-white px-4 py-2 text-sm font-semibold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-50"
      >
        Reload
      </button>
    </main>
  );
}