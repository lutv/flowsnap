import React, { useState } from 'react';
import {
  FileText,
  Folder,
  ExternalLink,
  X,
  Sparkles,
  Download,
  ArrowUp,
  ArrowDown,
  Edit3,
  Save,
  Trash2,
  Shield,
  Code,
  Copy,
  Check,
  GripVertical,
  RefreshCw
} from 'lucide-react';
import { formatBytes, resolveAssetUrl } from '../api/client.js';

export default function StepEditorModal({
  theme,
  inspectDetail,
  imageVersion,
  copiedPath,
  onCopyPath,
  onOpenFinder,
  onClose,
  onUpdateStep,
  onReorderSteps,
  onDeleteStep,
  onOpenRedactor,
  onAiEnhance,
  aiEnhancing,
  onExportRecording,
  exportBusyKey,
  onSaveMarkdown,
  savingMarkdown,
  onZoomImage
}) {
  const isDark = theme === 'dark';
  const [viewMode, setViewMode] = useState('steps');
  const [editingStepId, setEditingStepId] = useState(null);
  const [stepDraft, setStepDraft] = useState({ aiTitle: '', aiDescription: '', aiValidation: '' });
  const [dragStepId, setDragStepId] = useState(null);
  const [isEditingMarkdown, setIsEditingMarkdown] = useState(false);
  const [editedMarkdown, setEditedMarkdown] = useState('');
  const [copiedMd, setCopiedMd] = useState(false);

  if (!inspectDetail) return null;

  const markdownText = inspectDetail.markdownContent ?? inspectDetail.markdown ?? '';
  const steps = inspectDetail.steps || [];

  const startStepEdit = (step) => {
    setEditingStepId(step.id);
    setStepDraft({
      aiTitle: step.aiTitle || step.label || '',
      aiDescription: step.aiDescription || '',
      aiValidation: step.aiValidation || ''
    });
  };

  const commitStepEdit = async (stepId) => {
    await onUpdateStep(inspectDetail.id, stepId, stepDraft);
    setEditingStepId(null);
  };

  const moveStepByOffset = async (index, offset) => {
    const targetIdx = index + offset;
    if (targetIdx < 0 || targetIdx >= steps.length) return;
    const ids = steps.map((s) => s.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(targetIdx, 0, moved);
    await onReorderSteps(inspectDetail.id, ids);
  };

  const handleDropOnStep = async (targetId) => {
    if (!dragStepId || dragStepId === targetId) {
      setDragStepId(null);
      return;
    }
    const ids = steps.map((s) => s.id);
    const fromIdx = ids.indexOf(dragStepId);
    const toIdx = ids.indexOf(targetId);
    if (fromIdx !== -1 && toIdx !== -1) {
      const [moved] = ids.splice(fromIdx, 1);
      ids.splice(toIdx, 0, moved);
      await onReorderSteps(inspectDetail.id, ids);
    }
    setDragStepId(null);
  };

  const subTabClass = (mode) => {
    if (viewMode === mode) {
      return isDark ? 'bg-zinc-800 text-white font-bold' : 'bg-white text-zinc-900 font-bold border border-zinc-300 shadow-xs';
    }
    return isDark ? 'text-zinc-400 hover:text-zinc-200' : 'text-zinc-600 hover:text-zinc-900';
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="border border-zinc-700 bg-zinc-950 w-full max-w-6xl h-[88vh] flex flex-col shadow-2xl">
        <div className="p-3 border-b border-zinc-800 bg-zinc-900/60 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-zinc-400" />
            <span className="font-bold text-zinc-100 text-sm">SOP_STUDIO: {inspectDetail.id}</span>
            <span className="text-[10px] text-zinc-500 border border-zinc-800 px-1.5 py-0.5">
              {steps.length} STEPS
            </span>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className={`flex items-center p-0.5 rounded border text-[10px] ${isDark ? 'border-zinc-800 bg-black' : 'border-zinc-300 bg-zinc-200/80'}`}>
              <button onClick={() => setViewMode('steps')} className={`px-2 py-0.5 rounded-xs ${subTabClass('steps')}`}>
                STEP_EDITOR
              </button>
              <button onClick={() => setViewMode('iframe')} className={`px-2 py-0.5 rounded-xs ${subTabClass('iframe')}`}>
                HTML_VIEWER
              </button>
              <button onClick={() => setViewMode('markdown')} className={`px-2 py-0.5 rounded-xs ${subTabClass('markdown')}`}>
                GUIDE.MD
              </button>
              <button onClick={() => setViewMode('files')} className={`px-2 py-0.5 rounded-xs ${subTabClass('files')}`}>
                SOURCE_FILES ({inspectDetail.files?.length || 0})
              </button>
            </div>

            <button
              disabled={aiEnhancing || steps.length === 0}
              onClick={() => onAiEnhance(inspectDetail.id)}
              className="px-2.5 py-1 border border-indigo-700 bg-indigo-950/60 hover:bg-indigo-900 text-indigo-200 font-bold text-[10px] flex items-center gap-1 rounded-xs disabled:opacity-40"
            >
              {aiEnhancing ? <RefreshCw className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
              {aiEnhancing ? 'MEMPROSES_AI...' : 'AI_ENHANCE'}
            </button>

            {['html-single', 'pdf', 'zip'].map((fmt) => {
              const label = fmt === 'html-single' ? 'HTML' : fmt.toUpperCase();
              const busy = exportBusyKey === `${inspectDetail.id}:${fmt}`;
              return (
                <button
                  key={fmt}
                  disabled={busy}
                  onClick={() => onExportRecording(inspectDetail.id, fmt)}
                  className="px-2 py-1 border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 text-[10px] font-semibold flex items-center gap-1 rounded-xs disabled:opacity-40"
                >
                  <Download className={`w-3 h-3 ${busy ? 'animate-bounce' : ''}`} />
                  {label}
                </button>
              );
            })}

            <button
              onClick={() => onOpenFinder(inspectDetail.id)}
              className="px-2 py-1 border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 text-[10px] font-semibold flex items-center gap-1 rounded-xs"
            >
              <Folder className="w-3 h-3 text-zinc-400" />
              FINDER
            </button>

            <a
              href={resolveAssetUrl(`/recordings/${inspectDetail.id}/index.html`, imageVersion)}
              target="_blank"
              rel="noreferrer"
              className="p-1 border border-zinc-800 hover:bg-zinc-800 text-zinc-300"
              title="Buka di tab baru"
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </a>

            <button onClick={onClose} className="p-1 border border-zinc-800 hover:bg-zinc-800 text-zinc-300">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-hidden">
          {viewMode === 'steps' && (
            <div className="h-full overflow-y-auto p-4 space-y-4">
              {steps.length === 0 ? (
                <div className="border border-dashed border-zinc-800 p-10 text-center text-zinc-500">
                  Semua langkah telah dihapus atau sesi ini belum memiliki tangkapan layar.
                </div>
              ) : (
                steps.map((st, idx) => {
                  const isEditing = editingStepId === st.id;
                  const actionRedactions = (st.redactions || []).filter((r) => (r.target || 'action') === 'action');
                  const resultRedactions = (st.redactions || []).filter((r) => r.target === 'result');

                  return (
                    <div
                      key={st.id || st.step}
                      draggable={!isEditing}
                      onDragStart={() => setDragStepId(st.id)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => handleDropOnStep(st.id)}
                      className={`border bg-black p-4 space-y-3 transition ${
                        dragStepId === st.id ? 'border-emerald-500 opacity-60' : 'border-zinc-800'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-850 pb-2">
                        <div className="flex items-center gap-2">
                          <GripVertical className="w-3.5 h-3.5 text-zinc-600 cursor-grab" />
                          <span className="font-bold text-zinc-100">LANGKAH #{st.step}</span>
                          <span className="text-[10px] px-1.5 py-0.5 border border-zinc-800 bg-zinc-900 text-zinc-300">
                            {st.type}
                          </span>
                          <span className="text-zinc-200 font-semibold">{st.aiTitle || st.label}</span>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            disabled={idx === 0}
                            onClick={() => moveStepByOffset(idx, -1)}
                            className="p-1 border border-zinc-800 hover:bg-zinc-800 text-zinc-300 disabled:opacity-30"
                            title="Geser ke atas"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            disabled={idx === steps.length - 1}
                            onClick={() => moveStepByOffset(idx, 1)}
                            className="p-1 border border-zinc-800 hover:bg-zinc-800 text-zinc-300 disabled:opacity-30"
                            title="Geser ke bawah"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                          {!isEditing ? (
                            <button
                              onClick={() => startStepEdit(st)}
                              className="px-2 py-1 border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 text-[10px] flex items-center gap-1"
                            >
                              <Edit3 className="w-3 h-3" />
                              EDIT_TEKS
                            </button>
                          ) : (
                            <button
                              onClick={() => commitStepEdit(st.id)}
                              className="px-2 py-1 bg-emerald-800 hover:bg-emerald-700 border border-emerald-500 text-white text-[10px] font-bold flex items-center gap-1"
                            >
                              <Save className="w-3 h-3" />
                              SIMPAN
                            </button>
                          )}
                          <button
                            onClick={() => onDeleteStep(inspectDetail.id, st.id)}
                            className="px-2 py-1 border border-red-900/70 hover:bg-red-950 text-red-400 text-[10px] flex items-center gap-1"
                            title="Hapus langkah ini"
                          >
                            <Trash2 className="w-3 h-3" />
                            HAPUS
                          </button>
                        </div>
                      </div>

                      {isEditing ? (
                        <div className="space-y-2 bg-zinc-950 p-3 border border-zinc-800">
                          <div>
                            <label className="text-[10px] text-zinc-400 block mb-1">JUDUL LANGKAH</label>
                            <input
                              type="text"
                              value={stepDraft.aiTitle}
                              onChange={(e) => setStepDraft((p) => ({ ...p, aiTitle: e.target.value }))}
                              className="w-full bg-black border border-zinc-700 px-2.5 py-1.5 text-xs text-zinc-100"
                            />
                          </div>
                          <div>
                            <label className="text-[10px] text-zinc-400 block mb-1">NARASI INSTRUKSI</label>
                            <textarea
                              rows={2}
                              value={stepDraft.aiDescription}
                              onChange={(e) => setStepDraft((p) => ({ ...p, aiDescription: e.target.value }))}
                              className="w-full bg-black border border-zinc-700 px-2.5 py-1.5 text-xs text-zinc-100"
                            />
                          </div>
                          <div>
                            <label className="text-[10px] text-zinc-400 block mb-1">VALIDASI HASIL</label>
                            <input
                              type="text"
                              value={stepDraft.aiValidation}
                              onChange={(e) => setStepDraft((p) => ({ ...p, aiValidation: e.target.value }))}
                              className="w-full bg-black border border-zinc-700 px-2.5 py-1.5 text-xs text-zinc-100"
                            />
                          </div>
                        </div>
                      ) : (
                        (st.aiDescription || st.aiValidation) && (
                          <div className="text-xs text-zinc-400 space-y-1">
                            {st.aiDescription && <p className="text-zinc-300">{st.aiDescription}</p>}
                            {st.aiValidation && (
                              <p className="text-emerald-400 text-[11px]">Validasi: {st.aiValidation}</p>
                            )}
                          </div>
                        )
                      )}

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-[10px] text-zinc-400">
                            <span>AKSI (SEBELUM)</span>
                            <button
                              onClick={() => onOpenRedactor(inspectDetail.id, st, 'action')}
                              className="px-2 py-0.5 border border-sky-800 bg-sky-950/40 hover:bg-sky-900/60 text-sky-300 flex items-center gap-1"
                            >
                              <Shield className="w-3 h-3" />
                              BLUR_AKSI ({actionRedactions.length})
                            </button>
                          </div>
                          <img
                            src={resolveAssetUrl(`/recordings/${inspectDetail.id}/${st.actionFile}`, imageVersion)}
                            alt="Aksi"
                            onClick={() => onZoomImage(resolveAssetUrl(`/recordings/${inspectDetail.id}/${st.actionFile}`, imageVersion))}
                            className="w-full border border-zinc-850 cursor-zoom-in"
                          />
                        </div>

                        {st.resultFile && (
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-[10px] text-zinc-400">
                              <span>HASIL (SESUDAH)</span>
                              <button
                                onClick={() => onOpenRedactor(inspectDetail.id, st, 'result')}
                                className="px-2 py-0.5 border border-sky-800 bg-sky-950/40 hover:bg-sky-900/60 text-sky-300 flex items-center gap-1"
                              >
                                <Shield className="w-3 h-3" />
                                BLUR_HASIL ({resultRedactions.length})
                              </button>
                            </div>
                            <img
                              src={resolveAssetUrl(`/recordings/${inspectDetail.id}/${st.resultFile}`, imageVersion)}
                              alt="Hasil"
                              onClick={() => onZoomImage(resolveAssetUrl(`/recordings/${inspectDetail.id}/${st.resultFile}`, imageVersion))}
                              className="w-full border border-zinc-850 cursor-zoom-in"
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {viewMode === 'iframe' && (
            <iframe
              key={`${inspectDetail.id}-${imageVersion}`}
              src={resolveAssetUrl(`/recordings/${inspectDetail.id}/index.html`, imageVersion)}
              title="SOP Viewer"
              className="w-full h-full border-0"
            />
          )}

          {viewMode === 'markdown' && (
            <div className="h-full flex flex-col p-4 space-y-2">
              <div className="flex items-center justify-between border-b border-zinc-850 pb-2">
                <div className="flex items-center gap-2">
                  <span className="text-zinc-300 font-bold text-[11px]">MARKDOWN SOURCE (GUIDE.MD)</span>
                  {isEditingMarkdown && (
                    <span className="text-[10px] text-amber-400 border border-amber-800 bg-amber-950/40 px-1.5 py-0.5">
                      MODE_EDIT_AKTIF
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {!isEditingMarkdown ? (
                    <>
                      <button
                        onClick={() => {
                          setEditedMarkdown(markdownText);
                          setIsEditingMarkdown(true);
                        }}
                        className="px-2.5 py-1 border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 text-zinc-100 flex items-center gap-1 font-semibold text-[11px]"
                      >
                        <Edit3 className="w-3 h-3 text-zinc-400" />
                        EDIT_SOP
                      </button>
                      <button
                        onClick={() => {
                          navigator.clipboard.writeText(markdownText);
                          setCopiedMd(true);
                          setTimeout(() => setCopiedMd(false), 2000);
                        }}
                        className="px-2 py-1 border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 flex items-center gap-1 text-[11px]"
                      >
                        {copiedMd ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                        {copiedMd ? 'COPIED' : 'COPY'}
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        onClick={() => setIsEditingMarkdown(false)}
                        className="px-2 py-1 border border-zinc-800 text-zinc-400 hover:text-white text-[11px]"
                      >
                        BATAL
                      </button>
                      <button
                        disabled={savingMarkdown}
                        onClick={async () => {
                          await onSaveMarkdown(inspectDetail.id, editedMarkdown);
                          setIsEditingMarkdown(false);
                        }}
                        className="px-2.5 py-1 bg-emerald-900 hover:bg-emerald-800 border border-emerald-600 text-emerald-100 font-bold flex items-center gap-1 text-[11px]"
                      >
                        <Save className="w-3 h-3" />
                        {savingMarkdown ? 'MENYIMPAN...' : 'SIMPAN_KE_DISK'}
                      </button>
                    </>
                  )}
                </div>
              </div>

              {isEditingMarkdown ? (
                <textarea
                  value={editedMarkdown}
                  onChange={(e) => setEditedMarkdown(e.target.value)}
                  className="flex-1 bg-black p-4 border border-zinc-700 focus:border-zinc-500 outline-none text-[11px] text-zinc-200 font-mono resize-none leading-relaxed"
                />
              ) : (
                <pre className="flex-1 bg-black p-4 border border-zinc-850 overflow-y-auto text-[11px] text-zinc-300 font-mono whitespace-pre-wrap select-all leading-relaxed">
                  {markdownText || '# Guide markdown belum ada'}
                </pre>
              )}
            </div>
          )}

          {viewMode === 'files' && (
            <div className="h-full flex flex-col p-4 space-y-3 overflow-y-auto">
              <div className="border border-zinc-800 bg-black p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="space-y-1">
                  <span className="text-[10px] text-zinc-500 font-mono block">DIREKTORI SUMBER (DISK):</span>
                  <code className="text-zinc-200 font-mono text-xs select-all">
                    {inspectDetail.absolutePath || `./recordings/${inspectDetail.id}`}
                  </code>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => onCopyPath(inspectDetail.absolutePath || `./recordings/${inspectDetail.id}`, 'modal-path')}
                    className="px-2.5 py-1 border border-zinc-800 hover:bg-zinc-800 text-zinc-300 text-[11px] flex items-center gap-1"
                  >
                    {copiedPath === 'modal-path' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                    {copiedPath === 'modal-path' ? 'COPIED' : 'SALIN_PATH'}
                  </button>
                  <button
                    onClick={() => onOpenFinder(inspectDetail.id)}
                    className="px-2.5 py-1 bg-zinc-100 hover:bg-white text-black font-semibold text-[11px] flex items-center gap-1.5"
                  >
                    <Folder className="w-3.5 h-3.5" />
                    BUKA_DI_FINDER
                  </button>
                </div>
              </div>

              <div className="border border-zinc-800 bg-black flex-1 overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-zinc-850 text-[10px] text-zinc-500 bg-zinc-950">
                      <th className="p-2.5">FILE NAME</th>
                      <th className="p-2.5">EXT</th>
                      <th className="p-2.5">SIZE</th>
                      <th className="p-2.5">MODIFIED</th>
                      <th className="p-2.5 text-right">AKSI</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-900 font-mono text-[11px]">
                    {inspectDetail.files && inspectDetail.files.length > 0 ? (
                      inspectDetail.files.map((f) => {
                        const fileExt = (f.ext || (f.name?.includes('.') ? `.${f.name.split('.').pop()}` : '')).toLowerCase();
                        const fileSizeLabel = f.size != null ? formatBytes(f.size) : `${f.sizeKb ?? 0} KB`;
                        const assetUrl = resolveAssetUrl(f.url, imageVersion);
                        return (
                          <tr key={f.name} className="hover:bg-zinc-900/40 transition">
                            <td className="p-2.5 flex items-center gap-2">
                              {(fileExt === '.png' || fileExt === '.jpg' || fileExt === '.jpeg' || fileExt === '.webp') && (
                                <img
                                  src={assetUrl}
                                  alt={f.name}
                                  onClick={() => onZoomImage(assetUrl)}
                                  className="w-7 h-5 object-cover border border-zinc-800 cursor-zoom-in"
                                />
                              )}
                              {fileExt === '.md' && <FileText className="w-4 h-4 text-emerald-400 shrink-0" />}
                              {fileExt === '.html' && <ExternalLink className="w-4 h-4 text-blue-400 shrink-0" />}
                              {fileExt === '.json' && <Code className="w-4 h-4 text-amber-400 shrink-0" />}
                              <span className="text-zinc-200 truncate select-all">{f.name}</span>
                            </td>
                            <td className="p-2.5 text-zinc-400 uppercase text-[10px]">{fileExt.replace('.', '') || 'FILE'}</td>
                            <td className="p-2.5 text-zinc-400">{fileSizeLabel}</td>
                            <td className="p-2.5 text-zinc-500 text-[10px]">{new Date(f.mtime).toLocaleString('id-ID')}</td>
                            <td className="p-2.5 text-right space-x-1">
                              {(fileExt === '.png' || fileExt === '.jpg' || fileExt === '.jpeg' || fileExt === '.webp') && (
                                <button
                                  onClick={() => onZoomImage(assetUrl)}
                                  className="px-2 py-0.5 border border-zinc-800 hover:bg-zinc-800 text-zinc-300 text-[10px]"
                                >
                                  ZOOM
                                </button>
                              )}
                              {fileExt === '.html' && (
                                <a
                                  href={assetUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="px-2 py-0.5 border border-zinc-800 hover:bg-zinc-800 text-zinc-300 text-[10px] inline-block"
                                >
                                  OPEN
                                </a>
                              )}
                              {fileExt === '.md' && (
                                <button
                                  onClick={() => {
                                    setEditedMarkdown(markdownText);
                                    setViewMode('markdown');
                                    setIsEditingMarkdown(true);
                                  }}
                                  className="px-2 py-0.5 border border-emerald-900 bg-emerald-950/40 text-emerald-300 text-[10px]"
                                >
                                  EDIT
                                </button>
                              )}
                              <button
                                onClick={() => onCopyPath(f.name, f.name)}
                                className="px-2 py-0.5 border border-zinc-800 hover:bg-zinc-800 text-zinc-400 text-[10px]"
                              >
                                {copiedPath === f.name ? 'COPIED' : 'NAME'}
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    ) : (
                      <tr>
                        <td colSpan="5" className="p-6 text-center text-zinc-600">
                          Tidak ada file sumber di folder ini.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
