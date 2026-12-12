import { useEffect, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { supabase } from '@/lib/supabase';
import { useSupabaseAuth } from '@/lib/supabase-auth';
import { ThemedAudio } from '@/components/themed-audio';
import { useParty } from '@/lib/store';

type Sound = {
  id: string;
  user_id: string;
  title: string | null;
  storage_path: string;
  created_at: string;
};

const BUCKET = 'sounds';

export function PluginSounds({ pluginId, pluginName }: { pluginId: string; pluginName: string }) {
  const { user } = useSupabaseAuth();
  const catalogUsers = useParty((state) => state.users);
  const [sounds, setSounds] = useState<Sound[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [title, setTitle] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    const { data, error: err } = await supabase
      .from('sound_plugins')
      .select('sounds(id, user_id, title, storage_path, created_at)')
      .eq('plugin_id', pluginId);

    if (err) {
      setError(err.message);
      setSounds([]);
    } else {
      const rows = (data ?? [])
        .map((row: any) => row.sounds)
        .filter(Boolean) as Sound[];
      setSounds(rows);
    }
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, [pluginId]);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file || !user) return;
    setUploading(true);
    setError(null);

    const ext = file.name.split('.').pop() || 'wav';
    const path = `${user.id}/${crypto.randomUUID()}.${ext}`;

    const { error: upErr } = await supabase.storage.from(BUCKET).upload(path, file, {
      contentType: file.type || 'audio/wav',
      upsert: false,
    });
    if (upErr) {
      setError(upErr.message);
      setUploading(false);
      return;
    }

    const { data: sound, error: insErr } = await supabase
      .from('sounds')
      .insert({
        user_id: user.id,
        title: title.trim() || file.name,
        storage_path: path,
      })
      .select()
      .single();

    if (insErr || !sound) {
      setError(insErr?.message ?? 'Failed to save metadata');
      setUploading(false);
      return;
    }

    await supabase.from('sound_plugins').insert({
      sound_id: sound.id,
      plugin_id: pluginId,
    });

    setTitle('');
    setFile(null);
    setUploading(false);
    load();
  };

  const publicUrl = (path: string) => {
    const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
    return data.publicUrl;
  };

  const displayName = (id: string) => {
    const known = catalogUsers.find((person) => person.id === id);
    if (known) return known.name;
    if (id === 'dev-ankit') return 'Ankit';
    if (id === 'dev-alexis') return 'Alexis';
    return id;
  };

  return (
    <section className="mt-6 border-2 border-line bg-surface p-5">
      <h2 className="font-display text-2xl font-bold">Sounds using {pluginName}</h2>

      {user && (
        <form onSubmit={handleUpload} className="mt-4 space-y-3">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Title (optional)"
            className="w-full bg-bg border border-line px-3 py-2 text-sm"
          />
          <input
            type="file"
            accept="audio/*,.wav,.mp3,.ogg,.flac"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="text-sm"
          />
          <button
            type="submit"
            disabled={!file || uploading}
            className="bg-lime text-black font-semibold px-4 py-2 text-sm disabled:opacity-50"
          >
            {uploading ? 'Uploading…' : 'Upload sound'}
          </button>
          {error && <p className="text-red-400 text-sm">{error}</p>}
        </form>
      )}

      <div className="mt-5 space-y-3">
        {loading && <p className="text-sm text-muted">Loading sounds…</p>}
        {!loading && sounds.length === 0 && (
          <p className="text-sm text-muted">No sounds yet for this plugin.</p>
        )}
        {sounds.map((s) => (
          <div key={s.id} className="border border-line p-3">
            <p className="font-medium">{s.title || 'Untitled'}</p>
            <p className="text-xs text-muted mb-2">
              by{' '}
              <Link
                to="/profile/$userId"
                params={{ userId: s.user_id }}
                className="font-semibold text-tan underline decoration-2 underline-offset-2 hover:text-lime"
              >
                {displayName(s.user_id)}
              </Link>
            </p>
            <ThemedAudio src={publicUrl(s.storage_path)} />
          </div>
        ))}
      </div>
    </section>
  );
}
