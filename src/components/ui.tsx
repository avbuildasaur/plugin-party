import { useEffect, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from "react";
import { twMerge } from "tailwind-merge";
import type { Category, Daw, Plugin, PriceType } from "@/lib/types";
import { CATEGORY_LABEL, DAW_LABEL, pluginLines, PRICE_LABEL } from "@/lib/types";
import { formatFireScore } from "@/lib/ranking";
import { resolvePluginImage } from "@/lib/plugin-images";
import { previewPathPrefix } from "@/lib/preview-path-prefix";
import { proxiedAvatarPath } from "@/lib/avatar-proxy";
import { cleanUrl } from "@/lib/makers";

export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

function useAssetSrc(path?: string): string | undefined {
  const [src, setSrc] = useState(path);
  useEffect(() => {
    if (!path) {
      setSrc(undefined);
      return;
    }
    let next = path;
    if (/^https?:\/\//i.test(path)) {
      const proxied = window.crossOriginIsolated ? proxiedAvatarPath(path) : null;
      next = proxied ?? path;
    }
    if (next.startsWith("/")) {
      const prefix = previewPathPrefix(window.location.hostname, window.location.pathname);
      if (prefix) next = `${prefix}${next}`;
    }
    setSrc(next);
  }, [path]);
  return src;
}

export function CategoryButton({
  active,
  label,
  count,
  onClick,
}: {
  active: boolean;
  label: string;
  count?: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "cat-btn inline-flex h-11 shrink-0 items-center border-2 px-4 font-edge text-base font-bold italic leading-none",
        active ? "border-lime bg-lime text-ink" : "border-line bg-surface text-fg hover:border-indigo",
      )}
    >
      <span>
        {label}
        {count != null ? (
          <span className={cn("ml-2 font-sans text-xs font-semibold not-italic", active ? "text-ink/70" : "text-violet")}>
            {count}
          </span>
        ) : null}
      </span>
    </button>
  );
}

export function PluginArt({
  plugin,
  rank,
  className,
}: {
  plugin: Plugin;
  rank?: number | null;
  className?: string;
}) {
  const src = useAssetSrc(resolvePluginImage(plugin.id, plugin.image));
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  return (
    <div className={cn("relative shrink-0 overflow-hidden border-2 border-line bg-[#0c1018]", className)}>
      {src && !failed ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className="h-full w-full object-contain"
        />
      ) : (
        <span className="grid h-full w-full place-items-center bg-indigo/30 font-display text-2xl font-bold text-tan">
          {plugin.name.slice(0, 1)}
        </span>
      )}
      {rank != null ? (
        <span
          className={cn(
            "absolute left-0 top-0 grid h-7 min-w-7 place-items-center px-1.5 font-display text-sm font-bold tabular-nums",
            rank === 1 ? "bg-tan text-ink" : "bg-indigo text-fg",
          )}
        >
          {rank}
        </span>
      ) : null}
    </div>
  );
}

export function PluginBlurb({ plugin, className }: { plugin: Plugin; className?: string }) {
  return (
    <p className={cn("w-full text-sm leading-relaxed text-muted", className)}>
      {pluginLines(plugin).join(" ")}
    </p>
  );
}

const BLOBS = ["/avatars/blob-1.svg", "/avatars/blob-2.svg", "/avatars/blob-3.svg", "/avatars/blob-4.svg", "/avatars/blob-5.svg"] as const;

function blobFor(seed: string): string {
  let hash = 2166136261;
  const text = seed.trim() || "?";
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return BLOBS[(hash >>> 0) % BLOBS.length];
}

export function Avatar({
  name,
  src,
  seed,
  hot = false,
  className,
}: {
  name: string;
  src?: string;
  seed?: string;
  hot?: boolean;
  className?: string;
}) {
  const photo = src?.trim();
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [photo]);
  const image = useAssetSrc((broken ? undefined : photo) || blobFor(seed || name));
  return (
    <span
      className={twMerge(
        "block h-10 w-10 shrink-0 overflow-hidden border-2",
        hot ? "border-violet" : "border-line",
        className,
      )}
    >
      {image ? (
        <img src={image} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" onError={() => setBroken(true)} />
      ) : null}
    </span>
  );
}

export function Pill({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "neutral" | "lime" | "hot" | "tan" | "violet" | "indigo";
}) {
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center border px-2 text-xs font-semibold",
        tone === "lime" && "border-lime bg-lime text-ink",
        tone === "hot" && "border-violet bg-violet text-hot-ink",
        tone === "tan" && "border-tan bg-tan text-ink",
        tone === "violet" && "border-violet/70 bg-violet/15 text-violet",
        tone === "indigo" && "border-indigo/70 bg-indigo/20 text-indigo",
        tone === "neutral" && "border-line bg-surface-2 text-muted",
      )}
    >
      {children}
    </span>
  );
}

export function PluginMeta({
  category,
  priceType,
  daw,
}: {
  category: Category;
  priceType: PriceType;
  daw: Daw;
}) {
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <Pill tone="violet">{CATEGORY_LABEL[category]}</Pill>
      <Pill tone={priceType === "paid" ? "tan" : "lime"}>{PRICE_LABEL[priceType]}</Pill>
      <Pill tone="indigo">{DAW_LABEL[daw]}</Pill>
    </span>
  );
}

function FireMark({ fill }: { fill: number }) {
  const amount = Math.max(0, Math.min(1, fill));
  return (
    <span className="relative inline-block text-[0.95em] leading-none" aria-hidden>
      <span style={{ opacity: 0.35 }}>🔥</span>
      {amount > 0 ? (
        <span className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: `${amount * 100}%` }}>
          <span className="absolute left-0 top-0">🔥</span>
        </span>
      ) : null}
    </span>
  );
}

/** 1100 is four fires, 1400 is seven, 1700+ is ten. Steps in between are partial. */
export function FireRating({ elo }: { elo: number }) {
  const score = Number(formatFireScore(elo));
  return (
    <span
      className="inline-flex max-w-full flex-wrap items-center gap-px leading-none"
      aria-label={`${score.toFixed(1)} of 10 fires`}
      title={`${score.toFixed(1)} of 10`}
    >
      {Array.from({ length: 10 }, (_, index) => (
        <FireMark key={index} fill={score - index} />
      ))}
    </span>
  );
}

export function MakerLink({ plugin, className }: { plugin: Plugin; className?: string }) {
  if (!plugin.url) return null;
  return (
    <a
      href={plugin.url}
      target="_blank"
      rel="noreferrer"
      className={cn(
        "inline-block max-w-full truncate text-sm font-semibold text-lime underline decoration-2 underline-offset-4",
        className,
      )}
    >
      {cleanUrl(plugin.url)}
    </a>
  );
}

export function LimitWarning({ reached, message }: { reached: boolean; message: string }) {
  if (!reached) return null;
  return (
    <p className="text-xs font-medium text-tan" role="status">
      {message}
    </p>
  );
}

export function ScoreMeter({ elo }: { elo: number }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <FireRating elo={elo} />
      <span className="w-10 shrink-0 text-right text-sm font-semibold tabular-nums text-lime">{formatFireScore(elo)}</span>
    </div>
  );
}

export function PrimaryButton({ className, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className={cn(
        "inline-flex h-11 items-center justify-center gap-2 border-2 border-lime bg-lime px-4 text-sm font-bold text-ink press",
        "transition-[filter,transform] duration-150 hover:brightness-105",
        "disabled:cursor-not-allowed disabled:opacity-40",
        className,
      )}
    />
  );
}

export function GhostButton({ className, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className={cn(
        "inline-flex h-11 items-center justify-center gap-2 border-2 border-line bg-surface px-4 text-sm font-bold text-fg press",
        "transition-[background-color,border-color,transform] duration-150 hover:border-indigo hover:bg-surface-2",
        "disabled:cursor-not-allowed disabled:opacity-40",
        className,
      )}
    />
  );
}

export function FieldLabel({ children, htmlFor }: { children: ReactNode; htmlFor?: string }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-muted">
      {children}
    </label>
  );
}

export function TextInput(props: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={cn(
        "h-11 w-full border-2 border-line bg-bg px-3 text-sm text-fg placeholder:text-muted",
        props.className,
      )}
    />
  );
}

export function SelectInput(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={cn("h-11 w-full border-2 border-line bg-bg px-3 text-sm text-fg", props.className)}
    />
  );
}