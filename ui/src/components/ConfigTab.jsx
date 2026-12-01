import React, { useState, useEffect } from 'react';
import {
  Moon,
  Sun,
  Check,
  Terminal,
  Zap,
  Activity,
  Plus,
  Trash2,
  Folder,
  Globe,
  Save,
  Sparkles
} from 'lucide-react';

export default function ConfigTab({
  theme,
  onSetTheme,
  profiles,
  onSaveProfile,
  onDeleteProfile,
  aiSettings,
  onSaveAiSettings,
  onOpenExtensionFolder,
  installingAgent,
  agentSetupResults,
  onSetupAgent,
  telemetry
}) {
  const isDark = theme === 'dark';

  const [newProfileName, setNewProfileName] = useState('');
  const [newProfileUrl, setNewProfileUrl] = useState('https://');
  const [savingProfile, setSavingProfile] = useState(false);

  const [provider, setProvider] = useState(aiSettings?.provider || 'gemini');
  const [model, setModel] = useState(aiSettings?.model || 'gemini-2.5-flash');
  const [endpoint, setEndpoint] = useState(aiSettings?.endpoint || 'http://localhost:11434');
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [savingAi, setSavingAi] = useState(false);

  useEffect(() => {
    if (!aiSettings) return;
    setProvider(aiSettings.provider || 'gemini');
    setModel(aiSettings.model || 'gemini-2.5-flash');
    setEndpoint(aiSettings.endpoint || 'http://localhost:11434');
  }, [aiSettings]);

  const isProfileValid = /^[a-z0-9][a-z0-9_-]{0,47}$/i.test(newProfileName.trim()) &&
    /^https?:\/\/.+/i.test(newProfileUrl.trim());

  const handleAddProfile = async (e) => {
    e.preventDefault();
    if (!isProfileValid) return;
    setSavingProfile(true);
    try {
      await onSaveProfile({
        name: newProfileName.trim().toLowerCase(),
        url: newProfileUrl.trim()
      });
      setNewProfileName('');
      setNewProfileUrl('https://');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveAi = async (clearApiKey = false) => {
    setSavingAi(true);
    try {
      await onSaveAiSettings({
        provider,
        model: model.trim(),
        endpoint: endpoint.trim(),
        apiKey: clearApiKey ? '' : apiKeyInput.trim(),
        clearApiKey
      });
      setApiKeyInput('');
    } finally {
      setSavingAi(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div className="border border-zinc-800 bg-zinc-950 p-5 space-y-4">
        <div className="font-bold text-zinc-100 border-b border-zinc-800 pb-2 flex items-center justify-between">
          <span>INTERFACE_THEME</span>
          <span className="text-[10px] text-zinc-500 font-mono uppercase">ACTIVE: {theme}</span>
        </div>
        <div className="grid grid-cols-2 gap-3 text-xs">
          <button
            onClick={() => onSetTheme('dark')}
            className={`p-3 border text-left flex items-center justify-between transition ${
              isDark ? 'border-zinc-300 bg-zinc-800 text-white font-bold' : 'border-zinc-800 hover:border-zinc-700 bg-black text-zinc-400'
            }`}
          >
            <div className="flex items-center gap-2">
              <Moon className="w-4 h-4 text-indigo-400" />
              <span>DARK MONO</span>
            </div>
            {isDark && <Check className="w-3.5 h-3.5 text-emerald-400" />}
          </button>
          <button
            onClick={() => onSetTheme('light')}
            className={`p-3 border text-left flex items-center justify-between transition ${
              !isDark ? 'border-zinc-500 bg-zinc-200 text-black font-bold' : 'border-zinc-800 hover:border-zinc-700 bg-black text-zinc-400'
            }`}
          >
            <div className="flex items-center gap-2">
              <Sun className="w-4 h-4 text-amber-500" />
              <span>LIGHT MONO</span>
            </div>
            {!isDark && <Check className="w-3.5 h-3.5 text-emerald-600" />}
          </button>
        </div>
      </div>

      <div className="border border-zinc-800 bg-zinc-950 p-5 space-y-3">
        <div className="flex items-center justify-between border-b border-zinc-800 pb-2">
          <span className="font-bold text-zinc-100 flex items-center gap-2">
            <Globe className="w-3.5 h-3.5 text-emerald-400" />
            CHROME_&_EDGE_EXTENSION (MANIFEST_V3)
          </span>
          <span className="text-[10px] text-emerald-400 border border-emerald-900 bg-emerald-950/40 px-1.5 py-0.5">
            HYBRID_PRIMARY
          </span>
        </div>
        <p className="text-zinc-400 text-[11px] leading-relaxed">
          Rekam langsung dari browser utama Anda (tanpa login ulang SSO/2FA) lalu edit hasilnya di Studio ini:
        </p>
        <ol className="list-decimal list-inside text-[11px] text-zinc-300 space-y-1 bg-black p-3 border border-zinc-850">
          <li>Buka <code>chrome://extensions</code> atau <code>edge://extensions</code></li>
          <li>Aktifkan <strong>Developer mode</strong></li>
          <li>Klik <strong>Load unpacked</strong> lalu pilih folder <code>./extension</code> di repo FlowSnap</li>
        </ol>
        <button
          onClick={onOpenExtensionFolder}
          className="px-3 py-1.5 border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 text-[11px] font-semibold flex items-center gap-1.5"
        >
          <Folder className="w-3.5 h-3.5 text-zinc-400" />
          BUKA_FOLDER_EXTENSION
        </button>
      </div>

      <div className="border border-zinc-800 bg-zinc-950 p-5 space-y-4">
        <div className="font-bold text-zinc-100 border-b border-zinc-800 pb-2">
          INSTANCE_PROFILES (CRUD)
        </div>
        <div className="divide-y divide-zinc-850">
          {profiles.map((p) => (
            <div key={p.name} className="py-2.5 flex items-center justify-between gap-2">
              <div className="truncate">
                <span className="font-bold text-zinc-200">{p.name}</span>
                {p.isDefault && (
                  <span className="ml-2 text-[9px] px-1 border border-emerald-800 text-emerald-400">DEFAULT</span>
                )}
                <span className="text-zinc-500 ml-2">{p.url}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <code className="text-zinc-600 hidden sm:inline">{p.outDir}</code>
                {p.name !== 'default' && (
                  <button
                    onClick={() => onDeleteProfile(p.name)}
                    className="p-1 border border-red-900/70 hover:bg-red-950 text-red-400"
                    title={`Hapus profil ${p.name}`}
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        <form onSubmit={handleAddProfile} className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-2 border-t border-zinc-850">
          <input
            type="text"
            placeholder="nama-profil (mis: staging)"
            value={newProfileName}
            onChange={(e) => setNewProfileName(e.target.value)}
            className="sm:col-span-4 bg-black border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-100"
          />
          <input
            type="url"
            placeholder="https://staging.example.com"
            value={newProfileUrl}
            onChange={(e) => setNewProfileUrl(e.target.value)}
            className="sm:col-span-6 bg-black border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-100"
          />
          <button
            type="submit"
            disabled={!isProfileValid || savingProfile}
            className="sm:col-span-2 bg-zinc-100 hover:bg-white text-black font-bold text-xs px-3 py-1.5 flex items-center justify-center gap-1 disabled:opacity-40"
          >
            <Plus className="w-3.5 h-3.5" />
            TAMBAH
          </button>
        </form>
      </div>

      <div className="border border-zinc-800 bg-zinc-950 p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-zinc-800 pb-2">
          <span className="font-bold text-zinc-100 flex items-center gap-2">
            <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
            AI_SYNTHESIS_CONFIGURATION
          </span>
          <span className="text-[10px] text-zinc-400">
            KEY: {aiSettings?.hasApiKey ? `TERSIMPAN (${aiSettings.apiKeyMasked})` : 'ENV / HEURISTIC'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="text-[10px] text-zinc-400 block mb-1">PROVIDER</label>
            <select
              value={provider}
              onChange={(e) => {
                const nextProv = e.target.value;
                setProvider(nextProv);
                if (nextProv === 'gemini') setModel('gemini-2.5-flash');
                else if (nextProv === 'openai') setModel('gpt-4o-mini');
                else setModel('llama3.2');
              }}
              className="w-full bg-black border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-100"
            >
              <option value="gemini">Google Gemini (Multimodal)</option>
              <option value="openai">OpenAI (Multimodal)</option>
              <option value="ollama">Ollama (Lokal Offline)</option>
            </select>
          </div>
          <div>
            <label className="text-[10px] text-zinc-400 block mb-1">MODEL</label>
            <input
              type="text"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              className="w-full bg-black border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-100"
            />
          </div>
          <div>
            <label className="text-[10px] text-zinc-400 block mb-1">API_KEY (OPSIONAL, DISIMPAN LOKAL)</label>
            <input
              type="password"
              placeholder={aiSettings?.hasApiKey ? aiSettings.apiKeyMasked : 'Isi API Key baru...'}
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
              className="w-full bg-black border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-100"
            />
          </div>
          <div>
            <label className="text-[10px] text-zinc-400 block mb-1">OLLAMA_ENDPOINT</label>
            <input
              type="url"
              value={endpoint}
              onChange={(e) => setEndpoint(e.target.value)}
              className="w-full bg-black border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-100"
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            disabled={savingAi}
            onClick={() => handleSaveAi(false)}
            className="px-3 py-1.5 bg-zinc-100 hover:bg-white text-black font-bold text-xs flex items-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5" />
            {savingAi ? 'MENYIMPAN...' : 'SIMPAN_KONFIGURASI_AI'}
          </button>
          {aiSettings?.hasApiKey && (
            <button
              disabled={savingAi}
              onClick={() => handleSaveAi(true)}
              className="px-3 py-1.5 border border-red-900 bg-red-950/40 hover:bg-red-900 text-red-300 text-xs"
            >
              HAPUS_KEY
            </button>
          )}
        </div>
      </div>

      <div className={`border p-5 space-y-4 transition ${isDark ? 'border-zinc-800 bg-zinc-950' : 'border-zinc-300 bg-white shadow-xs'}`}>
        <div className="flex items-center justify-between border-b border-zinc-850 pb-2">
          <span className="font-bold text-zinc-100 flex items-center gap-2">
            <Terminal className="w-3.5 h-3.5 text-indigo-400" />
            AI_AGENT_INTEGRATION (MCP_SERVERS & SKILLS)
          </span>
          <span className="text-[10px] text-zinc-500 font-mono">AUTONOMOUS_READY</span>
        </div>

        <button
          disabled={installingAgent}
          onClick={onSetupAgent}
          className={`w-full py-2.5 font-bold text-xs flex items-center justify-center gap-2 transition rounded-xs ${
            isDark ? 'bg-zinc-100 hover:bg-white text-black' : 'bg-zinc-900 hover:bg-black text-white shadow-xs'
          }`}
        >
          <Zap className={`w-3.5 h-3.5 ${installingAgent ? 'animate-spin' : ''}`} />
          <span>{installingAgent ? 'MENDAFTARKAN MCP & SKILL...' : 'PASANG / REGISTRASI MCP & SKILL KE SEMUA AGENT'}</span>
        </button>

        {agentSetupResults && (
          <div className="p-3 border border-emerald-800 bg-emerald-950/30 text-emerald-300 text-[11px] font-mono space-y-1">
            <div className="font-bold text-emerald-200">Registrasi Berhasil:</div>
            <div>• {agentSetupResults.mcpServers.length} MCP Client Terkonfigurasi</div>
            <div>• {agentSetupResults.skills.length} File SKILL.md Terpasang</div>
          </div>
        )}
      </div>

      <div className="border border-zinc-800 bg-zinc-950 p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-zinc-800 pb-2">
          <span className="font-bold text-zinc-100 flex items-center gap-2">
            <Activity className="w-3.5 h-3.5 text-emerald-400" />
            SYSTEM_TELEMETRY_&_MEMORY_DIAGNOSTICS
          </span>
          <span className="text-[10px] text-emerald-400 border border-emerald-900 bg-emerald-950/40 px-1.5 py-0.5">
            STABLE
          </span>
        </div>

        {telemetry ? (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
            <div className="border border-zinc-850 bg-black p-2.5 space-y-1">
              <span className="text-[10px] text-zinc-500 block">RESIDENT_RAM (RSS)</span>
              <span className="text-sm font-bold text-zinc-100">{telemetry.rssMb} MB</span>
            </div>
            <div className="border border-zinc-850 bg-black p-2.5 space-y-1">
              <span className="text-[10px] text-zinc-500 block">V8_HEAP_USED</span>
              <span className="text-sm font-bold text-zinc-100">{telemetry.heapUsedMb} MB</span>
            </div>
            <div className="border border-zinc-850 bg-black p-2.5 space-y-1">
              <span className="text-[10px] text-zinc-500 block">TOTAL_HEAP</span>
              <span className="text-sm font-bold text-zinc-100">{telemetry.heapTotalMb} MB</span>
            </div>
            <div className="border border-zinc-850 bg-black p-2.5 space-y-1">
              <span className="text-[10px] text-zinc-500 block">EXTERNAL_BUFFERS</span>
              <span className="text-sm font-bold text-zinc-100">{telemetry.externalMb} MB</span>
            </div>
          </div>
        ) : (
          <div className="text-zinc-600 text-center py-2">Memuat data telemetri proses...</div>
        )}
      </div>
    </div>
  );
}
