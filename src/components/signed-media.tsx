import { useEffect, useRef, useState } from "react";
import { ThemedAudio } from "@/components/themed-audio";
import { signedMediaUrl, type MediaKind } from "@/lib/media";

function useSignedSrc(kind: MediaKind, id: string) {
  const [src, setSrc] = useState("");
  const [error, setError] = useState("");
  const [nonce, setNonce] = useState(0);
  const tries = useRef(0);

  useEffect(() => {
    let stopped = false;
    let timer = 0;
    async function mint(apply: boolean) {
      const result = await signedMediaUrl(kind, id, nonce > 0 && apply);
      if (stopped) return;
      if ("error" in result) {
        if (apply) setError(result.error);
        return;
      }
      if (apply) {
        setError("");
        setSrc(result.url);
      }
      const wait = Math.max(5_000, result.expiresAt - Date.now() - 30_000);
      timer = window.setTimeout(() => void mint(false), wait);
    }
    void mint(true);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [kind, id, nonce]);

  const reload = () => {
    if (tries.current >= 2) {
      setError("Couldn't open that file.");
      return;
    }
    tries.current += 1;
    setNonce((value) => value + 1);
  };

  return { src, error, reload };
}

export function SignedAudio({ kind, id, className }: { kind: MediaKind; id: string; className?: string }) {
  const { src, error, reload } = useSignedSrc(kind, id);
  if (error) return <p className="text-sm text-tan">{error}</p>;
  if (!src) return <p className="text-sm text-muted">Loading sound…</p>;
  return (
    <div className={className}>
      <ThemedAudio src={src} onError={reload} />
    </div>
  );
}

export function SignedVideo({ kind, id }: { kind: MediaKind; id: string }) {
  const { src, error, reload } = useSignedSrc(kind, id);
  if (error) return <p className="text-sm text-tan">{error}</p>;
  if (!src) return <p className="text-sm text-muted">Loading clip…</p>;
  return <video src={src} controls className="aspect-video w-full bg-black" preload="metadata" onError={reload} />;
}