import React, { useState } from 'react';
import {
  RefreshCw,
  Copy,
  Check,
  Folder,
  Camera,
  Play,
  Edit3,
  ExternalLink,
  Trash2,
  Download,
  ChevronLeft,
  ChevronRight,
  Maximize2
} from 'lucide-react';
import { resolveAssetUrl } from '../api/client.js';

export default function LibraryTab({
  theme,
  recordings,
  loadingLib,
  searchQuery,
  onSearchChange,
  onRefresh,
  copiedPath,
  onCopyPath,
  onOpenFinder,
  onResumeRecording,
  onOpenEditor,
  onDeleteRecording,
  onExportRecording,
  exportBusyKey,
  imageVersion,
  onZoomImage
}) {
  const isDark = theme === 'dark';
  const [expandedBrowseId, setExpandedBrowseId] = useState(null);
  const [browsingStepIndex, setBrowsingStepIndex] = useState({});
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  const filtered = recordings.filter((r) =>
    `${r.title} ${r.id}`.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
        <div>
          <span className="font-bold text-sm text-zinc-100">RECORDED_SOP_ARCHIVE</span>
          <span className="text-zinc-500 ml-2">({recordings.length} directories)</span>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="text"
            placeholder="Filter nama SOP..."
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            className="bg-black border border-zinc-800 px-2.5 py-1 text-xs text-zinc-200 placeholder-zinc-600 focus:outline-none"
          />
          <button
            onClick={onRefresh}
            className="px-2.5 py-1 border border-zinc-800 hover:bg-zinc-900 text-zinc-300"
            title="Refresh daftar rekaman"
          >
            <RefreshCw className={`w-3 h-3 ${loadingLib ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="border border-zinc-850 bg-zinc-950 p-8 text-center text-zinc-500 space-y-2">
          <div className="font-bold text-zinc-300">
            {recordings.length === 0 ? 'Belum ada SOP tersimpan.' : 'Tidak ada SOP yang cocok dengan pencarian.'}
          </div>
          <div className="text-[11px]">
            Mulai rekam workflow lewat <strong>Chrome Extension</strong> atau tab <strong>[1] RECORDER</strong>.
          </div>
        </div>
      ) : (
        <div className="divide-y divide-zinc-850 border border-zinc-800 bg-zinc-950">
          {filtered.map((rec) => {
            const isExpanded = expandedBrowseId === rec.id;
            const currentStepIdx = Math.min(
              browsingStepIndex[rec.id] || 0,
              Math.max(0, (rec.steps?.length || 1) - 1)
            );
            const currentStep = rec.steps?.[currentStepIdx] || rec.steps?.[0];
            const totalSteps = rec.steps ? rec.steps.length : rec.stepsCount || 0;
            const confirmingDelete = confirmDeleteId === rec.id;

            return (
              <div key={rec.id} className="transition">
                <div className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:bg-zinc-900/40 transition">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-zinc-100 text-xs">{rec.title}</span>
                      <span className="text-[10px] text-zinc-400 border border-zinc-800 px-1.5 py-0.5">
                        {rec.stepsCount} steps
                      </span>
                      <span className="text-[10px] text-indigo-300 border border-indigo-900/60 px-1.5 py-0.5">
                        {(rec.source || 'playwright').toUpperCase()}
                      </span>
                      {rec.hasGuide && (
                        <span className="text-[10px] text-emerald-400 border border-emerald-900/60 px-1.5 py-0.5">
                          GUIDE.MD_OK
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-zinc-500 font-mono flex items-center gap-1.5 flex-wrap">
                      <span>{rec.outDir} • {new Date(rec.updatedAt).toLocaleString('id-ID')}</span>
                      <span className="text-zinc-700">|</span>
                      <button
                        onClick={() => onCopyPath(rec.absolutePath || rec.outDir, rec.id)}
                        className="text-zinc-400 hover:text-zinc-200 flex items-center gap-1 text-[10px]"
                      >
                        {copiedPath === rec.id ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedPath === rec.id ? 'COPIED' : 'COPY_PATH'}</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      onClick={() => onOpenFinder(rec.id)}
                      className={`px-2 py-1 border font-semibold text-[10px] flex items-center gap-1 rounded-xs ${
                        isDark ? 'border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-zinc-200' : 'border-zinc-300 bg-white hover:bg-zinc-100 text-zinc-800'
                      }`}
                    >
                      <Folder className="w-3 h-3 text-zinc-400" />
                      FINDER
                    </button>

                    {totalSteps > 0 && (
                      <button
                        onClick={() => setExpandedBrowseId(isExpanded ? null : rec.id)}
                        className={`px-2 py-1 border text-[10px] font-semibold flex items-center gap-1 rounded-xs ${
                          isExpanded
                            ? (isDark ? 'border-zinc-500 bg-zinc-800 text-white' : 'border-zinc-500 bg-zinc-200 text-zinc-900')
                            : (isDark ? 'border-zinc-800 bg-zinc-900/80 text-zinc-300' : 'border-zinc-300 bg-white text-zinc-800')
                        }`}
                      >
                        <Camera className="w-3 h-3 text-zinc-400" />
                        <span>{isExpanded ? 'TUTUP_FOTO' : `FOTO (${totalSteps})`}</span>
                      </button>
                    )}

                    <button
                      onClick={() => onResumeRecording(rec)}
                      className={`px-2 py-1 border font-semibold text-[10px] flex items-center gap-1 rounded-xs ${
                        isDark ? 'border-emerald-800 bg-emerald-950/40 hover:bg-emerald-900 text-emerald-300' : 'border-emerald-300 bg-emerald-50 text-emerald-800'
                      }`}
                    >
                      <Play className="w-2.5 h-2.5 fill-current" />
                      RESUME
                    </button>

                    <button
                      onClick={() => onOpenEditor(rec.id)}
                      className={`px-2.5 py-1 border font-bold text-[10px] flex items-center gap-1 rounded-xs ${
                        isDark ? 'border-zinc-600 bg-zinc-800 hover:bg-zinc-700 text-white' : 'border-zinc-300 bg-white hover:bg-zinc-100 text-zinc-900'
                      }`}
                    >
                      <Edit3 className="w-3 h-3" />
                      EDIT_SOP
                    </button>

                    {['html-single', 'pdf', 'zip', 'markdown'].map((fmt) => {
                      const labelMap = { 'html-single': 'HTML', pdf: 'PDF', zip: 'ZIP', markdown: 'MD' };
                      const busy = exportBusyKey === `${rec.id}:${fmt}`;
                      return (
                        <button
                          key={fmt}
                          disabled={busy}
                          onClick={() => onExportRecording(rec.id, fmt)}
                          className={`px-2 py-1 border text-[10px] font-semibold flex items-center gap-1 rounded-xs disabled:opacity-50 ${
                            isDark ? 'border-zinc-800 bg-black hover:bg-zinc-800 text-zinc-300' : 'border-zinc-300 bg-zinc-50 hover:bg-zinc-100 text-zinc-800'
                          }`}
                          title={`Download portable ${labelMap[fmt]}`}
                        >
                          <Download className={`w-2.5 h-2.5 ${busy ? 'animate-bounce' : ''}`} />
                          {labelMap[fmt]}
                        </button>
                      );
                    })}

                    <a
                      href={resolveAssetUrl(`/recordings/${rec.id}/index.html`, imageVersion)}
                      target="_blank"
                      rel="noreferrer"
                      className={`px-2 py-1 font-semibold text-[10px] flex items-center gap-1 rounded-xs ${
                        isDark ? 'border border-zinc-300 bg-zinc-100 hover:bg-white text-black' : 'app-btn-dark'
                      }`}
                    >
                      <ExternalLink className="w-3 h-3" />
                      TAB
                    </a>

                    {confirmingDelete ? (
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => {
                            setConfirmDeleteId(null);
                            onDeleteRecording(rec.id);
                          }}
                          className="px-2 py-1 bg-red-900 hover:bg-red-800 border border-red-600 text-white text-[10px] font-bold rounded-xs"
                        >
                          KONFIRMASI
                        </button>
                        <button
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1 border border-zinc-700 text-zinc-400 text-[10px] rounded-xs"
                        >
                          BATAL
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => setConfirmDeleteId(rec.id)}
                        className="p-1 border border-red-900/60 hover:bg-red-950/60 text-red-400 rounded-xs"
                        title="Hapus rekaman ini"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {!isExpanded && rec.steps && rec.steps.length > 0 && (
                  <div className="px-4 pb-3 pt-0 flex items-center gap-2 overflow-x-auto">
                    <span className="text-[10px] text-zinc-600 font-mono shrink-0">PREVIEWS:</span>
                    {rec.steps.slice(0, 6).map((st, sIdx) => (
                      <div
                        key={st.id || sIdx}
                        onClick={() => {
                          setBrowsingStepIndex((prev) => ({ ...prev, [rec.id]: sIdx }));
                          setExpandedBrowseId(rec.id);
                        }}
                        className="group relative cursor-pointer border border-zinc-850 hover:border-zinc-500 bg-black w-24 h-14 shrink-0 overflow-hidden"
                      >
                        <img
                          src={resolveAssetUrl(`/recordings/${rec.id}/${st.actionFile}`, imageVersion)}
                          alt={`Step ${st.step}`}
                          className="w-full h-full object-cover group-hover:scale-105 transition"
                          loading="lazy"
                        />
                        <div className="absolute top-1 left-1 text-[9px] font-mono font-bold px-1 bg-black/85 text-zinc-300 border border-zinc-700">
                          #{String(st.step).padStart(2, '0')}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {isExpanded && currentStep && (
                  <div className="p-4 border-t border-zinc-850 bg-black/50 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="text-xs font-bold text-zinc-200">
                        LANGKAH #{currentStep.step}/{totalSteps} — {currentStep.aiTitle || currentStep.label}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          disabled={currentStepIdx === 0}
                          onClick={() =>
                            setBrowsingStepIndex((prev) => ({ ...prev, [rec.id]: Math.max(0, currentStepIdx - 1) }))
                          }
                          className="p-1 border border-zinc-700 disabled:opacity-30"
                        >
                          <ChevronLeft className="w-3.5 h-3.5" />
                        </button>
                        <button
                          disabled={currentStepIdx >= totalSteps - 1}
                          onClick={() =>
                            setBrowsingStepIndex((prev) => ({
                              ...prev,
                              [rec.id]: Math.min(totalSteps - 1, currentStepIdx + 1)
                            }))
                          }
                          className="p-1 border border-zinc-700 disabled:opacity-30"
                        >
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div
                        onClick={() => onZoomImage(resolveAssetUrl(`/recordings/${rec.id}/${currentStep.actionFile}`, imageVersion))}
                        className="relative border border-zinc-800 bg-black cursor-zoom-in group"
                      >
                        <img
                          src={resolveAssetUrl(`/recordings/${rec.id}/${currentStep.actionFile}`, imageVersion)}
                          alt="Action"
                          className="w-full max-h-[340px] object-contain mx-auto"
                        />
                        <div className="absolute bottom-2 right-2 px-2 py-0.5 bg-black/80 text-zinc-200 text-[10px] border border-zinc-700 flex items-center gap-1">
                          <Maximize2 className="w-3 h-3" />
                          ZOOM
                        </div>
                      </div>
                      {currentStep.resultFile && (
                        <div
                          onClick={() => onZoomImage(resolveAssetUrl(`/recordings/${rec.id}/${currentStep.resultFile}`, imageVersion))}
                          className="relative border border-zinc-800 bg-black cursor-zoom-in group"
                        >
                          <img
                            src={resolveAssetUrl(`/recordings/${rec.id}/${currentStep.resultFile}`, imageVersion)}
                            alt="Result"
                            className="w-full max-h-[340px] object-contain mx-auto"
                          />
                          <div className="absolute bottom-2 right-2 px-2 py-0.5 bg-black/80 text-zinc-200 text-[10px] border border-zinc-700 flex items-center gap-1">
                            <Maximize2 className="w-3 h-3" />
                            ZOOM
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
