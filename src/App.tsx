import { useState } from 'react';
import { useStore, Category } from './store';

const CATEGORIES: Category[] = ['eq', 'compressor', 'reverb', 'delay', 'saturation', 'limiter', 'utility'];

function App() {
  const { currentUserId, switchUser, users, getRankedPlugins, rankPlugin, addPlugin, feed, plugins } = useStore();
  const [activeCategory, setActiveCategory] = useState<Category>('reverb');
  const [rankingMode, setRankingMode] = useState(false);
  const [newPluginName, setNewPluginName] = useState('');
  const [selectedPlugin, setSelectedPlugin] = useState<string | null>(null);

  const ranked = getRankedPlugins(currentUserId, activeCategory);

  const startRanking = (pluginId: string) => {
    setSelectedPlugin(pluginId);
    setRankingMode(true);
  };

  const handleAdd = () => {
    if (!newPluginName.trim()) return;
    const id = addPlugin({
      name: newPluginName,
      maker: 'Unknown',
      category: activeCategory,
      priceType: 'paid',
      daw: 'all',
    });
    startRanking(id);
    setNewPluginName('');
  };

  const doComparison = (won: boolean) => {
    if (!selectedPlugin) return;
    const opponents = ranked.filter(p => p.id !== selectedPlugin);
    const comparisons = opponents.slice(0, 1).map(o => ({ opponentId: o.id, won }));
    rankPlugin(activeCategory, selectedPlugin, comparisons.length ? comparisons : [{ opponentId: 'none', won: true }]);
    setRankingMode(false);
    setSelectedPlugin(null);
  };

  if (rankingMode && selectedPlugin) {
    const plugin = plugins.find(p => p.id === selectedPlugin);
    return (
      <div className="min-h-screen bg-[#0d0d0d] text-white flex flex-col items-center justify-center p-8">
        <h2 className="text-3xl mb-8">Is <span className="text-[#4ade80]">{plugin?.name}</span> better?</h2>
        <div className="flex gap-8">
          <button onClick={() => doComparison(true)} className="px-12 py-6 bg-[#4ade80] text-black text-xl rounded-lg font-bold">Better</button>
          <button onClick={() => doComparison(false)} className="px-12 py-6 bg-gray-700 text-xl rounded-lg">Worse</button>
        </div>
        <p className="mt-8 text-gray-400">Prototype ranking flow (simplified for speed)</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0d0d0d] text-white">
      <header className="p-4 border-b border-gray-800 flex justify-between items-center">
        <h1 className="text-2xl font-bold text-[#4ade80]">Plugin Party</h1>
        <select
          value={currentUserId}
          onChange={(e) => switchUser(e.target.value)}
          className="bg-[#1a1a1a] border border-gray-700 px-3 py-1 rounded"
        >
          {users.map(u => <option key={u.id} value={u.id}>You are: {u.name}</option>)}
        </select>
      </header>

      <nav className="flex border-b border-gray-800">
        {CATEGORIES.map(cat => (
          <button
            key={cat}
            onClick={() => setActiveCategory(cat)}
            className={`px-6 py-3 capitalize ${activeCategory === cat ? 'border-b-2 border-[#4ade80] text-[#4ade80]' : 'text-gray-400'}`}
          >
            {cat}
          </button>
        ))}
      </nav>

      <main className="p-6">
        <div className="flex gap-4 mb-6">
          <input
            value={newPluginName}
            onChange={(e) => setNewPluginName(e.target.value)}
            placeholder="Add plugin name..."
            className="bg-[#1a1a1a] border border-gray-700 px-4 py-2 rounded flex-1"
          />
          <button onClick={handleAdd} className="bg-[#4ade80] text-black px-6 py-2 rounded font-bold">+ Add</button>
        </div>

        <div className="space-y-3">
          {ranked.map(p => (
            <div key={p.id} className="bg-[#1a1a1a] p-4 rounded flex justify-between items-center">
              <div>
                <span className="text-[#4ade80] font-mono mr-3">#{p.rank}</span>
                <span className="font-semibold">{p.name}</span>
                <span className="text-gray-400 ml-2 text-sm">{p.maker}</span>
              </div>
              <span className="text-[#4ade80]">{p.score.toFixed(0)}</span>
            </div>
          ))}
          {ranked.length === 0 && <p className="text-gray-500">No plugins ranked yet. Add one!</p>}
        </div>
      </main>

      <section className="p-6 border-t border-gray-800">
        <h2 className="text-xl mb-4">Feed</h2>
        <div className="space-y-2">
          {feed.slice(0, 5).map(f => (
            <div key={f.id} className="text-sm text-gray-300">
              <strong>{f.userName}</strong> ranked {f.pluginName} #{f.rank} in {f.category}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

export default App;
