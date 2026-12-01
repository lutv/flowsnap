import React from 'react';
import { Shield, Sun, Moon } from 'lucide-react';

export default function TopBar({
  theme,
  onToggleTheme,
  activeTab,
  onSelectTab,
  recordingsCount,
  engineStatus,
  logsCount,
  isLogConsoleOpen,
  onToggleLogConsole,
  telemetry,
  isRecording,
  sessionStatus,
  recordingSource,
  processPid,
  autoRedact
}) {
  const isDark = theme === 'dark';

  const tabClass = (tabName) => {
    if (activeTab === tabName) {
      return isDark
        ? 'bg-zinc-800 text-white font-bold shadow-xs'
        : 'bg-white text-zinc-900 font-bold shadow-xs border border-zinc-300';
    }
    return isDark ? 'text-zinc-400 hover:text-zinc-200' : 'text-zinc-600 hover:text-zinc-900';
  };

  return (
    <header
      className={`border-b px-5 py-3 flex flex-wrap items-center justify-between gap-3 sticky top-0 z-40 transition ${
        isDark ? 'border-zinc-800 bg-zinc-950' : 'border-zinc-200 bg-white shadow-xs'
      }`}
    >
      <div className="flex items-center gap-3">
        <div className="app-logo-badge w-6 h-6 border flex items-center justify-center font-bold text-[11px] rounded-xs shadow-xs">
          FS
        </div>
        <div className="flex items-center gap-2">
          <span className={`font-bold tracking-tight text-sm ${isDark ? 'text-zinc-100' : 'text-zinc-900'}`}>
            flowsnap
          </span>
          <span
            className={`text-[10px] px-1.5 py-0.5 rounded border ${
              isDark ? 'text-zinc-500 border-zinc-800' : 'text-zinc-600 border-zinc-300 bg-zinc-50'
            }`}
          >
            v1.0.0
          </span>
          <button
            onClick={onToggleLogConsole}
            className={`flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] border font-mono transition shadow-xs ${
              engineStatus === 'ONLINE'
                ? (isDark
                    ? 'border-emerald-800/80 bg-emerald-950/40 text-emerald-300 hover:bg-emerald-950/70'
                    : 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100')
                : (isDark
                    ? 'border-amber-800/80 bg-amber-950/40 text-amber-300 hover:bg-amber-950/70 animate-pulse'
                    : 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 animate-pulse')
            }`}
            title="Klik untuk membuka Console / Log Viewer"
          >
            <span className={`w-1.5 h-1.5 rounded-full ${engineStatus === 'ONLINE' ? 'bg-emerald-400' : 'bg-amber-400'}`} />
            <span>{engineStatus === 'ONLINE' ? 'SSE: LIVE' : 'ENGINE: OFFLINE'}</span>
            <span className="opacity-70">[{logsCount}]</span>
          </button>
        </div>
      </div>

      <div
        className={`flex items-center p-0.5 rounded border transition ${
          isDark ? 'border-zinc-800 bg-zinc-900/60' : 'border-zinc-300 bg-zinc-200/80'
        }`}
      >
        <button onClick={() => onSelectTab('recorder')} className={`px-3 py-1 flex items-center gap-1.5 transition text-[11px] rounded-xs ${tabClass('recorder')}`}>
          [1] RECORDER {isRecording && <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-ping ml-1" />}
        </button>
        <button onClick={() => onSelectTab('library')} className={`px-3 py-1 flex items-center gap-1.5 transition text-[11px] rounded-xs ${tabClass('library')}`}>
          [2] LIBRARY ({recordingsCount})
        </button>
        <button onClick={() => onSelectTab('settings')} className={`px-3 py-1 flex items-center gap-1.5 transition text-[11px] rounded-xs ${tabClass('settings')}`}>
          [3] CONFIG
        </button>
      </div>

      <div className="flex items-center gap-2.5 text-[11px]">
        {telemetry && (
          <span
            className={`border px-2 py-0.5 flex items-center gap-1.5 rounded-xs transition ${
              isDark ? 'text-zinc-300 border-zinc-800 bg-zinc-900/60' : 'text-zinc-800 border-zinc-300 bg-white shadow-xs'
            }`}
            title="Resident Set Size (RAM) & V8 Heap Memory Usage"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            RAM: {telemetry.rssMb}MB <span className="text-zinc-500">[{telemetry.heapUsedMb}MB]</span>
          </span>
        )}

        {isRecording ? (
          <span className="flex items-center gap-1.5 text-red-400 bg-red-950/40 border border-red-800 px-2 py-0.5 rounded-xs">
            <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
            {recordingSource === 'extension' ? 'EXT_REC' : `PW_REC (PID:${processPid || '?'})`}
          </span>
        ) : sessionStatus === 'paused' ? (
          <span className="flex items-center gap-1.5 text-amber-400 bg-amber-950/40 border border-amber-800 px-2 py-0.5 rounded-xs">
            <span className="w-2 h-2 rounded-full bg-amber-400" />
            PAUSED
          </span>
        ) : (
          <span
            className={`flex items-center gap-1.5 px-2 py-0.5 rounded-xs border transition ${
              isDark ? 'text-emerald-400 border-zinc-800' : 'text-emerald-700 border-emerald-300 bg-emerald-50'
            }`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            STANDBY
          </span>
        )}

        <span
          className={`px-2 py-0.5 flex items-center gap-1 rounded-xs border transition ${
            isDark ? 'text-zinc-400 border-zinc-800' : 'text-zinc-600 border-zinc-300 bg-white shadow-xs'
          }`}
        >
          <Shield className="w-3 h-3 text-zinc-500" />
          REDACT: {autoRedact ? '10PX' : 'OFF'}
        </span>

        <button
          onClick={onToggleTheme}
          className={`px-2.5 py-0.5 border flex items-center gap-1.5 transition text-[11px] font-bold rounded-xs ${
            isDark
              ? 'border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-zinc-200'
              : 'border-zinc-300 bg-white hover:bg-zinc-100 text-zinc-800 shadow-xs'
          }`}
        >
          {isDark ? (
            <>
              <Sun className="w-3.5 h-3.5 text-amber-400" />
              <span>LIGHT</span>
            </>
          ) : (
            <>
              <Moon className="w-3.5 h-3.5 text-indigo-500" />
              <span>DARK</span>
            </>
          )}
        </button>
      </div>
    </header>
  );
}
