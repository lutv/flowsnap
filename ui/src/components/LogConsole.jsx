import React from 'react';
import { Terminal, RefreshCw, Copy, Trash2, X, AlertCircle } from 'lucide-react';
import { getApiBase } from '../api/client.js';

export default function LogConsole({
  isOpen,
  theme,
  logs,
  logFilter,
  onFilterChange,
  engineStatus,
  onSync,
  onCopyAll,
  onClear,
  onReconnect,
  onClose
}) {
  if (!isOpen) return null;
  const isDark = theme === 'dark';

  return (
    <div
      className={`fixed bottom-0 left-0 right-0 z-50 border-t shadow-2xl transition-all duration-200 flex flex-col backdrop-blur-md max-h-[380px] h-[320px] ${
        isDark ? 'bg-zinc-950/95 border-zinc-800 text-zinc-200' : 'bg-white/95 border-zinc-300 text-zinc-800'
      }`}
    >
      <div
        className={`flex items-center justify-between px-4 py-2 border-b text-[11px] select-none ${
          isDark ? 'border-zinc-800/80 bg-zinc-900/60' : 'border-zinc-200 bg-zinc-100/80'
        }`}
      >
        <div className="flex items-center gap-3">
          <span className="font-bold flex items-center gap-1.5 tracking-wider">
            <Terminal className="w-3.5 h-3.5 text-emerald-400" />
            FLOWSNAP_SYSTEM_CONSOLE
          </span>

          <span
            className={`px-2 py-0.5 rounded text-[10px] border flex items-center gap-1.5 ${
              engineStatus === 'ONLINE'
                ? (isDark ? 'border-emerald-800 bg-emerald-950/50 text-emerald-300' : 'border-emerald-300 bg-emerald-50 text-emerald-800')
                : (isDark ? 'border-amber-800 bg-amber-950/50 text-amber-300' : 'border-amber-300 bg-amber-50 text-amber-800')
            }`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${engineStatus === 'ONLINE' ? 'bg-emerald-400' : 'bg-amber-400'}`} />
            {engineStatus === 'ONLINE'
              ? `127.0.0.1:${getApiBase() ? getApiBase().split(':').pop() : '3456'} [CONNECTED]`
              : 'ENGINE OFFLINE'}
          </span>

          <div className="flex items-center gap-1 ml-2">
            {['ALL', 'ERROR', 'ACTION', 'INFO'].map((flt) => (
              <button
                key={flt}
                onClick={() => onFilterChange(flt)}
                className={`px-2 py-0.5 text-[10px] rounded transition ${
                  logFilter === flt
                    ? (isDark ? 'bg-zinc-800 text-white font-bold' : 'bg-zinc-300 text-zinc-900 font-bold')
                    : (isDark ? 'text-zinc-400 hover:text-zinc-200' : 'text-zinc-600 hover:text-zinc-900')
                }`}
              >
                {flt}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={onSync}
            className={`px-2 py-1 flex items-center gap-1 text-[10px] border rounded transition ${
              isDark ? 'border-zinc-700 bg-zinc-800 hover:bg-zinc-700' : 'border-zinc-300 bg-zinc-100 hover:bg-zinc-200'
            }`}
          >
            <RefreshCw className="w-3 h-3" />
            SYNC
          </button>
          <button
            onClick={onCopyAll}
            className={`px-2 py-1 flex items-center gap-1 text-[10px] border rounded transition ${
              isDark ? 'border-zinc-700 bg-zinc-800 hover:bg-zinc-700' : 'border-zinc-300 bg-zinc-100 hover:bg-zinc-200'
            }`}
          >
            <Copy className="w-3 h-3" />
            COPY
          </button>
          <button
            onClick={onClear}
            className={`px-2 py-1 flex items-center gap-1 text-[10px] border rounded transition ${
              isDark ? 'border-zinc-700 bg-zinc-800 hover:bg-zinc-700' : 'border-zinc-300 bg-zinc-100 hover:bg-zinc-200'
            }`}
          >
            <Trash2 className="w-3 h-3" />
            CLEAR
          </button>
          <button
            onClick={onClose}
            className={`p-1 rounded text-zinc-400 hover:text-white transition ${
              isDark ? 'hover:bg-zinc-800' : 'hover:bg-zinc-200'
            }`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {engineStatus !== 'ONLINE' && (
        <div
          className={`px-4 py-1.5 text-[11px] border-b flex items-center justify-between ${
            isDark ? 'bg-amber-950/30 border-amber-900/50 text-amber-200' : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>Engine FlowSnap belum terdeteksi di <strong>{getApiBase() || 'http://127.0.0.1:3456'}</strong>.</span>
          </div>
          <div className="flex items-center gap-2">
            <code className="bg-black/40 px-1.5 py-0.5 rounded text-[10px] font-bold">flowsnap server</code>
            <button
              onClick={onReconnect}
              className="px-2 py-0.5 bg-amber-600 hover:bg-amber-500 text-white font-bold rounded text-[10px]"
            >
              RECONNECT
            </button>
          </div>
        </div>
      )}

      <div className="flex-1 p-3 overflow-y-auto font-mono text-[11px] space-y-1">
        {logs.length === 0 ? (
          <div className="text-zinc-500 italic py-6 text-center">
            Belum ada aktivitas tercatat. Log sistem akan tampil real-time via SSE di sini.
          </div>
        ) : (
          logs
            .filter((l) => logFilter === 'ALL' || l.level === logFilter)
            .map((log) => {
              const levelColors = {
                INFO: isDark ? 'text-cyan-400' : 'text-cyan-700',
                ACTION: isDark ? 'text-emerald-400 font-bold' : 'text-emerald-700 font-bold',
                WARN: isDark ? 'text-amber-400' : 'text-amber-700',
                ERROR: isDark ? 'text-red-400 font-bold' : 'text-red-700 font-bold',
                DEBUG: 'text-zinc-500'
              };
              return (
                <div key={log.id} className="flex items-start gap-2 leading-relaxed hover:bg-zinc-800/20 px-1 rounded">
                  <span className="text-zinc-500 text-[10px] shrink-0 select-none">[{log.timestamp}]</span>
                  <span className={`px-1 rounded text-[9px] font-bold shrink-0 select-none ${levelColors[log.level] || 'text-zinc-400'}`}>
                    [{log.level}]
                  </span>
                  <span
                    className={`break-all flex-1 ${
                      log.level === 'ERROR'
                        ? (isDark ? 'text-red-200' : 'text-red-900')
                        : (isDark ? 'text-zinc-300' : 'text-zinc-800')
                    }`}
                  >
                    {log.message}
                  </span>
                </div>
              );
            })
        )}
      </div>
    </div>
  );
}
