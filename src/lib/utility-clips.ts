const DB_NAME = "plugin-party-clips";
const STORE = "clips";

export interface UtilityClip {
  id: string;
  pluginId: string;
  userId: string;
  title: string;
  createdAt: number;
}

interface StoredClip extends UtilityClip {
  blob: Blob;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: "id" });
        store.createIndex("byPlugin", "pluginId");
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function listUtilityClips(pluginId: string): Promise<UtilityClip[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const index = tx.objectStore(STORE).index("byPlugin");
    const request = index.getAll(pluginId);
    request.onsuccess = () => {
      const rows = (request.result as StoredClip[])
        .map(({ blob: _blob, ...clip }) => clip)
        .sort((a, b) => b.createdAt - a.createdAt);
      resolve(rows);
    };
    request.onerror = () => reject(request.error);
  });
}

export async function utilityClipUrl(id: string): Promise<string | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE, "readonly").objectStore(STORE).get(id);
    request.onsuccess = () => {
      const row = request.result as StoredClip | undefined;
      resolve(row ? URL.createObjectURL(row.blob) : null);
    };
    request.onerror = () => reject(request.error);
  });
}

export async function saveUtilityClip(clip: UtilityClip, blob: Blob): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE, "readwrite").objectStore(STORE).put({ ...clip, blob });
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

export function clipDuration(file: File): Promise<number> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "metadata";
    video.onloadedmetadata = () => {
      const duration = video.duration;
      URL.revokeObjectURL(url);
      resolve(duration);
    };
    video.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Couldn't read that clip."));
    };
    video.src = url;
  });
}
