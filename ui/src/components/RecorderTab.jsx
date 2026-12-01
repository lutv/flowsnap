import React, { useState } from 'react';
import {
  Terminal,
  Play,
  Square,
  Folder,
  Radio,
  Eye,
  X,
  RefreshCw,
  Copy,
  Check,
  Camera,
  Maximize2,
  Globe
} from 'lucide-react';
import { resolveAssetUrl } from '../api/client.js';

export default function RecorderTab({
  theme,
  targetUrl,
  onTargetUrlChange,
  sopTitle,
  onSopTitleChange,
  outFolder,
  onOutFolderChange,
  selectedProfile,
  onSelectProfile,
  profiles,
  autoResult,
  onAutoResultChange,
  autoRedact,
  onAutoRedactChange,
  aiEnhance,
  onAiEnhanceChange,
  isRecording,
  sessionStatus,
  recordingSource,
  recordings,
  liveSession,
  liveSteps,
  latestStep,
  dismissedSession,
  onDismissSession,
  imageVersion,
  copiedPath,
  onCopyPath,
  onOpenFinder,
  onStartRecording,
  onStopRecording,
  onStopExtension,
  onOpenEditor,
  onInspectStep,
  onZoomImage
}) {
  const isDark = theme === 'dark';
  const [previewMode, setPreviewMode] = useState('feed');

  const isFolderValid = /^[a-zA-Z0-9._-]+$/.test(outFolder);
  const isUrlValid = /^https?:\/\/.+/i.test(targetUrl.trim());
  const existingMatch = recordings.find((r) => r.id === outFolder);
  const extActive = recordingSource === 'extension' && (sessionStatus === 'recording' || sessionStatus === 'paused');

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 space-y-4">
          {extActive && (
            <div className="border border-emerald-700 bg-emerald-950/30 p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-emerald-300 flex items-center gap-2 text-xs">
                  <Globe className="w-3.5 h-3.5" />
                  CHROME_EXTENSION_{sessionStatus.toUpperCase()}
                </span>
                <span className="text-[10px] text-emerald-400 border border-emerald-800 px-1.5 py-0.5">
                  {liveSession?.folder}
                </span>
              </div>
              <p className="text-[11px] text-zinc-400">
                Perekaman berjalan langsung dari browser utama Anda. Setiap klik dan screenshot masuk ke Stream Monitor secara real-time.
              </p>
              <div className="flex items-center gap-2 pt-1">
                <button
                  onClick={() => onOpenEditor(liveSession?.folder)}
                  className="flex-1 py-2 border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-zinc-100 font-bold text-[11px]"
                >
                  BUKA_STEP_EDITOR
                </button>
                <button
                  onClick={onStopExtension}
                  className="py-2 px-3 bg-red-950 hover:bg-red-900 text-red-200 border border-red-700 font-bold text-[11px]"
                >
                  STOP_EXT
                </button>
              </div>
            </div>
          )}

          <div className="border border-zinc-800 bg-zinc-950 p-4 space-y-3.5">
            <div className="flex items-center justify-between pb-2.5 border-b border-zinc-800/80">
              <span className="font-bold text-zinc-100 flex items-center gap-1.5">
                <Terminal className="w-3.5 h-3.5 text-zinc-400" />
                HYBRID_SESSION_CONTROLLER
              </span>
              <span className="text-[10px] text-zinc-500 font-mono">PLAYWRIGHT / MV3</span>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-zinc-400 text-[11px]">TARGET_URL</label>
                <button
                  onClick={() => onTargetUrlChange('https://demo.odoo.com')}
                  className="text-zinc-500 hover:text-zinc-300 underline text-[10px]"
                >
                  [demo.odoo.com]
                </button>
              </div>
              <input
                type="url"
                value={targetUrl}
                onChange={(e) => onTargetUrlChange(e.target.value)}
                disabled={isRecording}
                className="w-full bg-black border border-zinc-800 px-3 py-1.5 text-zinc-100 placeholder-zinc-700 focus:outline-none focus:border-zinc-500"
              />
              {!isUrlValid && (
                <div className="text-[10px] text-red-400 mt-1">URL harus diawali http:// atau https://</div>
              )}
            </div>

            <div>
              <label className="block text-zinc-400 text-[11px] mb-1">DOCUMENT_TITLE</label>
              <input
                type="text"
                value={sopTitle}
                onChange={(e) => onSopTitleChange(e.target.value)}
                disabled={isRecording}
                className="w-full bg-black border border-zinc-800 px-3 py-1.5 text-zinc-100 placeholder-zinc-700 focus:outline-none focus:border-zinc-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-zinc-400 text-[11px]">OUTPUT_DIR</label>
                  <button
                    type="button"
                    onClick={() => onOpenFinder(outFolder)}
                    className="text-zinc-500 hover:text-zinc-300 text-[10px] flex items-center gap-1 transition"
                  >
                    <Folder className="w-2.5 h-2.5" />
                    [FINDER]
                  </button>
                </div>
                <div className="flex items-center border border-zinc-800 bg-black px-2">
                  <span className="text-zinc-600">./recordings/</span>
                  <input
                    type="text"
                    value={outFolder}
                    onChange={(e) => onOutFolderChange(e.target.value)}
                    disabled={isRecording}
                    className="w-full bg-transparent py-1.5 text-zinc-100 focus:outline-none"
                  />
                </div>
                {!isFolderValid && (
                  <div className="text-[10px] text-red-400 mt-1">Gunakan hanya huruf, angka, titik, -, atau _</div>
                )}
              </div>

              <div>
                <label className="block text-zinc-400 text-[11px] mb-1">PROFILE</label>
                <select
                  value={selectedProfile}
                  onChange={(e) => onSelectProfile(e.target.value)}
                  disabled={isRecording}
                  className="w-full bg-black border border-zinc-800 px-2 py-1.5 text-zinc-100 focus:outline-none"
                >
                  {profiles.map((p) => (
                    <option key={p.name} value={p.name}>
                      {p.name.toUpperCase()}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="pt-2 border-t border-zinc-850 grid grid-cols-3 gap-1.5 text-[10px]">
              <label
                className={`flex items-center gap-1.5 border p-1.5 cursor-pointer transition ${
                  isDark
                    ? 'border-zinc-800 bg-zinc-900/40 hover:border-zinc-700 text-zinc-300'
                    : 'border-zinc-300 bg-white hover:bg-zinc-50 text-zinc-800 shadow-xs'
                }`}
              >
                <input
                  type="checkbox"
                  checked={autoResult}
                  onChange={(e) => onAutoResultChange(e.target.checked)}
                  disabled={isRecording}
                  className="accent-zinc-800"
                />
                <span className="font-semibold">DUAL_SHOT</span>
              </label>

              <label
                className={`flex items-center gap-1.5 border p-1.5 cursor-pointer transition ${
                  isDark
                    ? 'border-zinc-800 bg-zinc-900/40 hover:border-zinc-700 text-zinc-300'
                    : 'border-zinc-300 bg-white hover:bg-zinc-50 text-zinc-800 shadow-xs'
                }`}
              >
                <input
                  type="checkbox"
                  checked={autoRedact}
                  onChange={(e) => onAutoRedactChange(e.target.checked)}
                  disabled={isRecording}
                  className="accent-zinc-800"
                />
                <span className="font-semibold">REDACT</span>
              </label>

              <label
                className={`flex items-center gap-1.5 border p-1.5 cursor-pointer transition ${
                  isDark
                    ? 'border-zinc-800 bg-zinc-900/40 hover:border-zinc-700 text-zinc-300'
                    : 'border-zinc-300 bg-white hover:bg-zinc-50 text-zinc-800 shadow-xs'
                }`}
              >
                <input
                  type="checkbox"
                  checked={aiEnhance}
                  onChange={(e) => onAiEnhanceChange(e.target.checked)}
                  disabled={isRecording}
                  className="accent-zinc-800"
                />
                <span className="font-semibold">AI_SYNTH</span>
              </label>
            </div>

            <div className="pt-2">
              {isRecording && recordingSource !== 'extension' ? (
                <button
                  onClick={onStopRecording}
                  className="w-full py-2.5 bg-red-950 hover:bg-red-900 text-red-200 font-bold flex items-center justify-center gap-2 border border-red-700 transition"
                >
                  <Square className="w-3.5 h-3.5 fill-red-400" />
                  STOP_RECORDING (FINALISASI DOKUMEN)
                </button>
              ) : (
                <div className="space-y-2">
                  {existingMatch && (
                    <button
                      disabled={!isFolderValid || !isUrlValid || extActive}
                      onClick={() =>
                        onStartRecording({
                          resume: true,
                          folder: outFolder,
                          absolutePath: existingMatch.absolutePath,
                          title: existingMatch.title || sopTitle
                        })
                      }
                      className={`w-full py-2.5 font-bold flex items-center justify-center gap-2 border transition disabled:opacity-40 ${
                        isDark
                          ? 'bg-emerald-950/80 hover:bg-emerald-900 text-emerald-300 border-emerald-600'
                          : 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600 shadow-sm'
                      }`}
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      RESUME_SESSION (LANJUTKAN "{outFolder}")
                    </button>
                  )}
                  <button
                    disabled={!isFolderValid || !isUrlValid || extActive}
                    onClick={() => onStartRecording({ resume: false })}
                    className={`w-full py-2.5 font-bold flex items-center justify-center gap-2 border transition disabled:opacity-40 ${
                      isDark
                        ? 'bg-zinc-100 hover:bg-white text-black border-white'
                        : 'bg-zinc-900 hover:bg-black text-white border-zinc-900 shadow-sm'
                    }`}
                  >
                    <Play className={`w-3.5 h-3.5 ${isDark ? 'fill-black' : 'fill-white'}`} />
                    LAUNCH_PLAYWRIGHT_SESSION
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className={`border p-3 space-y-2 text-[11px] transition ${isDark ? 'border-zinc-850 bg-zinc-950' : 'border-zinc-300 bg-white shadow-xs'}`}>
            <div className="text-zinc-300 font-bold flex items-center justify-between border-b border-zinc-850 pb-1.5">
              <span>HOTKEY_CAPTURE</span>
              <span className="text-zinc-500 text-[10px]">EXTENSION / CHROMIUM HUD</span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-zinc-400">
              <div className={`flex items-center justify-between p-1.5 border ${isDark ? 'bg-black border-zinc-900' : 'bg-zinc-50 border-zinc-200'}`}>
                <span>Klik Elemen</span>
                <kbd className="font-bold text-[10px]">Auto Dual</kbd>
              </div>
              <div className={`flex items-center justify-between p-1.5 border ${isDark ? 'bg-black border-zinc-900' : 'bg-zinc-50 border-zinc-200'}`}>
                <span>Manual Snap</span>
                <kbd className="font-bold text-[10px]">F8</kbd>
              </div>
              <div className={`flex items-center justify-between p-1.5 border ${isDark ? 'bg-black border-zinc-900' : 'bg-zinc-50 border-zinc-200'}`}>
                <span>Modal Snap</span>
                <kbd className="font-bold text-[10px]">F9</kbd>
              </div>
              <div className={`flex items-center justify-between p-1.5 border ${isDark ? 'bg-black border-zinc-900' : 'bg-zinc-50 border-zinc-200'}`}>
                <span>Submit Form</span>
                <kbd className="font-bold text-[10px]">Enter</kbd>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 flex flex-col space-y-4">
          <div className="border border-zinc-800 bg-zinc-950 flex-1 flex flex-col min-h-[480px]">
            <div
              className={`p-3.5 border-b flex flex-wrap items-center justify-between gap-2 transition ${
                isDark ? 'border-zinc-800 bg-zinc-900/40' : 'border-zinc-200 bg-zinc-100/90'
              }`}
            >
              <div className="flex items-center gap-2">
                <Radio className={`w-3.5 h-3.5 ${isRecording ? 'text-red-400 animate-pulse' : 'text-zinc-500'}`} />
                <span className="font-bold text-zinc-100">
                  {isRecording
                    ? `LIVE_STREAMING (${recordingSource === 'extension' ? 'CHROME_EXTENSION' : 'CHROMIUM'})`
                    : 'STREAM_MONITOR (STANDBY)'}
                </span>
                {liveSession?.folder && !dismissedSession && (
                  <span className="text-[10px] text-zinc-500 font-mono">
                    • {liveSession.folder} ({liveSteps.length} STEPS)
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5 text-[10px]">
                {liveSession?.folder && !dismissedSession && (
                  <button
                    onClick={() => onOpenFinder(liveSession.folder)}
                    className={`px-2 py-1 border flex items-center gap-1 transition text-[11px] font-medium rounded-xs ${
                      isDark ? 'bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border-zinc-800' : 'bg-white hover:bg-zinc-50 text-zinc-800 border-zinc-300 shadow-xs'
                    }`}
                  >
                    <Folder className="w-3 h-3 text-zinc-400" />
                    FINDER
                  </button>
                )}

                {!isRecording && liveSession?.folder && !dismissedSession && (
                  <>
                    <button
                      onClick={() => {
                        onOutFolderChange(liveSession.folder);
                        onStartRecording({ resume: true, folder: liveSession.folder });
                      }}
                      className={`px-2.5 py-1 border flex items-center gap-1 font-bold transition text-[11px] rounded-xs ${
                        isDark ? 'bg-emerald-950/80 hover:bg-emerald-900 text-emerald-300 border-emerald-700' : 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600 shadow-xs'
                      }`}
                    >
                      <Play className="w-2.5 h-2.5 fill-current" />
                      CONTINUE
                    </button>
                    <button
                      onClick={() => onDismissSession(true)}
                      className={`px-2 py-1 border flex items-center gap-1 transition text-[11px] font-medium rounded-xs ${
                        isDark ? 'bg-zinc-900 hover:bg-zinc-800 text-zinc-400 border-zinc-800' : 'bg-white hover:bg-zinc-50 text-zinc-700 border-zinc-300 shadow-xs'
                      }`}
                    >
                      <X className="w-3 h-3" />
                      TUTUP
                    </button>
                  </>
                )}

                {liveSession?.folder && !dismissedSession && (
                  <button
                    onClick={() => onOpenEditor(liveSession.folder)}
                    className={`px-2 py-1 flex items-center gap-1 border text-[11px] font-medium transition rounded-xs ${
                      isDark ? 'bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border-zinc-700' : 'bg-white hover:bg-zinc-50 text-zinc-800 border-zinc-300 shadow-xs'
                    }`}
                  >
                    <Eye className="w-3 h-3" />
                    EDIT_SOP
                  </button>
                )}
              </div>
            </div>

            {liveSession?.folder && !dismissedSession && (
              <div
                className={`px-3.5 py-1.5 border-b flex items-center justify-between text-[10px] font-mono ${
                  isDark ? 'border-zinc-850 bg-black/60 text-zinc-500' : 'border-zinc-200 bg-zinc-50 text-zinc-600'
                }`}
              >
                <div className="flex items-center gap-1.5 truncate">
                  <span className="text-zinc-500">SOURCE:</span>
                  <span className="truncate select-all text-zinc-300">
                    {liveSession.absolutePath || `./recordings/${liveSession.folder}`}
                  </span>
                </div>
                <button
                  onClick={() => onCopyPath(liveSession.absolutePath || `./recordings/${liveSession.folder}`, 'live')}
                  className="flex items-center gap-1 text-[10px] text-zinc-400 hover:text-zinc-200"
                >
                  {copiedPath === 'live' ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedPath === 'live' ? 'COPIED' : 'COPY'}</span>
                </button>
              </div>
            )}

            {dismissedSession && !isRecording ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3 min-h-[460px]">
                <div className={`w-10 h-10 border flex items-center justify-center ${isDark ? 'border-zinc-800 bg-zinc-900 text-zinc-600' : 'border-zinc-300 bg-white text-zinc-500'}`}>
                  <Folder className="w-5 h-5 text-zinc-500" />
                </div>
                <div className="space-y-1">
                  <span className="font-bold text-zinc-200 text-xs block">STREAM MONITOR STANDBY</span>
                  <p className="text-zinc-500 text-[11px] max-w-sm">
                    Mulai rekam lewat Chrome Extension atau form di samping, atau buka tab <strong>[2] LIBRARY</strong> untuk mengedit SOP tersimpan.
                  </p>
                </div>
                {liveSession?.folder && (
                  <button
                    onClick={() => onDismissSession(false)}
                    className={`px-3 py-1.5 border text-[11px] flex items-center gap-1.5 ${
                      isDark ? 'border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-zinc-300' : 'border-zinc-300 bg-white hover:bg-zinc-100 text-zinc-800'
                    }`}
                  >
                    <RefreshCw className="w-3 h-3" />
                    BUKA KEMBALI ({liveSession.folder})
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className={`border-b px-3 py-1.5 flex items-center justify-between ${isDark ? 'border-zinc-850 bg-black' : 'border-zinc-200 bg-zinc-50'}`}>
                  <div className={`flex items-center p-0.5 rounded border text-[10px] ${isDark ? 'border-zinc-800 bg-zinc-950' : 'border-zinc-300 bg-zinc-200/70'}`}>
                    <button
                      onClick={() => setPreviewMode('feed')}
                      className={`px-2.5 py-0.5 rounded-xs ${
                        previewMode === 'feed'
                          ? (isDark ? 'bg-zinc-800 text-white font-bold' : 'bg-white text-zinc-900 font-bold border border-zinc-300')
                          : 'text-zinc-400'
                      }`}
                    >
                      STREAM FEED
                    </button>
                    <button
                      onClick={() => setPreviewMode('guide_frame')}
                      className={`px-2.5 py-0.5 rounded-xs ${
                        previewMode === 'guide_frame'
                          ? (isDark ? 'bg-zinc-800 text-white font-bold' : 'bg-white text-zinc-900 font-bold border border-zinc-300')
                          : 'text-zinc-400'
                      }`}
                    >
                      LIVE GUIDE HTML
                    </button>
                  </div>
                  <span className="text-[10px] text-zinc-500 font-mono">
                    {isRecording ? 'LIVE_SSE_STREAM' : 'STANDBY'}
                  </span>
                </div>

                {previewMode === 'feed' && (
                  <div className="flex-1 p-4 flex flex-col justify-between space-y-4 overflow-y-auto max-h-[560px]">
                    {latestStep ? (
                      <div
                        className={`p-3.5 space-y-2.5 border-2 transition ${
                          isRecording
                            ? (isDark ? 'border-emerald-800/80 bg-emerald-950/20' : 'border-emerald-600/70 bg-emerald-50/60')
                            : (isDark ? 'border-zinc-800 bg-zinc-950' : 'border-zinc-200 bg-white shadow-xs')
                        }`}
                      >
                        <div className="flex items-center justify-between pb-2 border-b border-zinc-850">
                          <div className="flex items-center gap-2">
                            <span className={`w-2 h-2 rounded-full ${isRecording ? 'bg-emerald-400 animate-ping' : 'bg-zinc-600'}`} />
                            <span className="font-bold text-xs text-zinc-200">
                              STEP #{String(latestStep.step).padStart(2, '0')} • {(latestStep.source || 'playwright').toUpperCase()}
                            </span>
                          </div>
                          <span className="text-[10px] px-1.5 py-0.5 border border-zinc-800 bg-zinc-900 text-zinc-400 font-semibold">
                            {latestStep.type?.toUpperCase()}
                          </span>
                        </div>

                        <div className="flex items-baseline justify-between text-zinc-300">
                          <span className="font-bold text-zinc-100 text-xs truncate max-w-[340px]">
                            {latestStep.aiTitle || latestStep.label || 'Elemen Terpilih'}
                          </span>
                          <span className="text-[10px] text-zinc-500 font-mono">
                            {latestStep.timestamp ? new Date(latestStep.timestamp).toLocaleTimeString('id-ID') : 'Realtime'}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-2.5 pt-1">
                          <div className="space-y-1">
                            <div className="text-[10px] text-zinc-400">[1] ACTION</div>
                            <div
                              onClick={() => onZoomImage(resolveAssetUrl(`/recordings/${liveSession.folder}/${latestStep.actionFile}`, imageVersion))}
                              className="group relative border border-zinc-800 bg-black aspect-video overflow-hidden cursor-zoom-in"
                            >
                              <img
                                src={resolveAssetUrl(`/recordings/${liveSession.folder}/${latestStep.actionFile}`, imageVersion)}
                                alt="Action Preview"
                                className="w-full h-full object-cover group-hover:scale-105 transition"
                              />
                              <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition">
                                <Maximize2 className="w-4 h-4 text-white" />
                              </div>
                            </div>
                          </div>

                          <div className="space-y-1">
                            <div className="text-[10px] text-zinc-400">[2] RESULT</div>
                            <div
                              onClick={() =>
                                latestStep.resultFile &&
                                onZoomImage(resolveAssetUrl(`/recordings/${liveSession.folder}/${latestStep.resultFile}`, imageVersion))
                              }
                              className="group relative border border-zinc-800 bg-black aspect-video overflow-hidden cursor-zoom-in"
                            >
                              {latestStep.resultFile ? (
                                <>
                                  <img
                                    src={resolveAssetUrl(`/recordings/${liveSession.folder}/${latestStep.resultFile}`, imageVersion)}
                                    alt="Result Preview"
                                    className="w-full h-full object-cover group-hover:scale-105 transition"
                                  />
                                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition">
                                    <Maximize2 className="w-4 h-4 text-white" />
                                  </div>
                                </>
                              ) : (
                                <div className="w-full h-full flex items-center justify-center text-zinc-600 text-[10px]">
                                  SINGLE_CAPTURE
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="border border-dashed border-zinc-800 p-8 text-center space-y-2 text-zinc-500">
                        <Camera className="w-6 h-6 mx-auto" />
                        <div className="font-medium">Belum ada langkah yang di-capture.</div>
                        <div className="text-[10px]">
                          Klik elemen lewat Chrome Extension atau launch Playwright session lalu tekan F8.
                        </div>
                      </div>
                    )}

                    <div className="space-y-2 pt-2 border-t border-zinc-850">
                      <div className="text-[11px] font-bold text-zinc-400 flex items-center justify-between">
                        <span>TIMELINE_HISTORI_LANGKAH ({liveSteps.length})</span>
                        <span className="text-[10px] text-zinc-500">KLIK KARTU UNTUK INSPEKSI</span>
                      </div>
                      <div className="space-y-1.5 max-h-[220px] overflow-y-auto pr-1">
                        {[...liveSteps].reverse().map((step) => (
                          <div
                            key={step.id || step.step}
                            onClick={() => onInspectStep(step)}
                            className={`p-2 border flex items-center justify-between cursor-pointer transition ${
                              latestStep?.step === step.step
                                ? 'border-emerald-700/60 bg-emerald-950/20'
                                : 'border-zinc-850 bg-black hover:border-zinc-700'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 truncate">
                              <span className="font-bold text-[11px] text-zinc-300">#{String(step.step).padStart(2, '0')}</span>
                              <span className="text-[10px] px-1 py-0.5 border border-zinc-800 bg-zinc-900 text-zinc-300">
                                {step.type}
                              </span>
                              <span className="text-xs font-semibold text-zinc-200 truncate max-w-[240px]">
                                {step.aiTitle || step.label}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              {step.isRedacted && (
                                <span className="text-[9px] px-1 border text-amber-400 border-amber-900 bg-amber-950/30">
                                  REDACTED
                                </span>
                              )}
                              <div className="w-6 h-4 border border-zinc-800 bg-zinc-900 overflow-hidden">
                                <img
                                  src={resolveAssetUrl(`/recordings/${liveSession?.folder}/${step.actionFile}`, imageVersion)}
                                  alt="thumb"
                                  className="w-full h-full object-cover"
                                />
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {previewMode === 'guide_frame' && (
                  <div className="flex-1 flex flex-col bg-black">
                    {liveSession?.folder && liveSession?.hasHtml ? (
                      <iframe
                        key={`${liveSession.folder}-${imageVersion}`}
                        src={resolveAssetUrl(`/recordings/${liveSession.folder}/index.html`, imageVersion)}
                        title="Live SOP Preview"
                        className="w-full flex-1 border-0 min-h-[460px]"
                      />
                    ) : (
                      <div className="flex-1 flex items-center justify-center p-8 text-zinc-600">
                        File index.html belum terbuat atau folder belum dipilih.
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
