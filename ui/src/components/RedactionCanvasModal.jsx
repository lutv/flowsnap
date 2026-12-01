import React, { useState, useRef } from 'react';
import { Shield, X, Save, Trash2, RefreshCw } from 'lucide-react';
import { resolveAssetUrl } from '../api/client.js';

export default function RedactionCanvasModal({
  recordingId,
  step,
  target = 'action',
  imageVersion,
  onSaveRedactions,
  onClose
}) {
  const initialBoxes = (step?.redactions || []).filter((b) => (b.target || 'action') === target);
  const [boxes, setBoxes] = useState(initialBoxes);
  const [blurRadius, setBlurRadius] = useState(14);
  const [dragStart, setDragStart] = useState(null);
  const [draftBox, setDraftBox] = useState(null);
  const [saving, setSaving] = useState(false);
  const containerRef = useRef(null);

  if (!step || !recordingId) return null;

  const rawFileName = target === 'result'
    ? (step.rawResultFile || step.resultFile)
    : (step.rawActionFile || step.actionFile);
  const imgUrl = resolveAssetUrl(`/recordings/${recordingId}/${rawFileName}`, imageVersion);

  const getNormalizedPoint = (clientX, clientY) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return { nx: 0, ny: 0, rect };
    const nx = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    return { nx, ny, rect };
  };

  const handlePointerDown = (e) => {
    if (e.button !== 0) return;
    const { nx, ny } = getNormalizedPoint(e.clientX, e.clientY);
    setDragStart({ nx, ny });
    setDraftBox({ x: nx, y: ny, w: 0, h: 0 });
  };

  const handlePointerMove = (e) => {
    if (!dragStart) return;
    const { nx, ny } = getNormalizedPoint(e.clientX, e.clientY);
    const x = Math.min(dragStart.nx, nx);
    const y = Math.min(dragStart.ny, ny);
    const w = Math.abs(nx - dragStart.nx);
    const h = Math.abs(ny - dragStart.ny);
    setDraftBox({ x, y, w, h });
  };

  const handlePointerUp = () => {
    if (!dragStart || !draftBox) {
      setDragStart(null);
      setDraftBox(null);
      return;
    }

    const rect = containerRef.current?.getBoundingClientRect();
    const minW = rect && rect.width > 0 ? 6 / rect.width : 0.01;
    const minH = rect && rect.height > 0 ? 6 / rect.height : 0.01;

    if (draftBox.w >= minW && draftBox.h >= minH) {
      setBoxes((prev) => [
        ...prev,
        {
          id: `red_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          target,
          x: Number(draftBox.x.toFixed(4)),
          y: Number(draftBox.y.toFixed(4)),
          w: Number(Math.min(draftBox.w, 1 - draftBox.x).toFixed(4)),
          h: Number(Math.min(draftBox.h, 1 - draftBox.y).toFixed(4)),
          blurRadius
        }
      ]);
    }
    setDragStart(null);
    setDraftBox(null);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const otherBoxes = (step.redactions || []).filter((b) => (b.target || 'action') !== target);
      await onSaveRedactions(recordingId, step.id, [...otherBoxes, ...boxes]);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="border border-zinc-700 bg-zinc-950 w-full max-w-5xl max-h-[92vh] flex flex-col shadow-2xl">
        <div className="p-3 border-b border-zinc-800 bg-zinc-900/70 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-sky-400" />
            <span className="font-bold text-zinc-100 text-xs">
              VISUAL_REDACTION_EDITOR • STEP #{step.step} ({target.toUpperCase()})
            </span>
            <span className="text-[10px] text-zinc-400 border border-zinc-800 px-1.5 py-0.5">
              {boxes.length} AREA BLUR
            </span>
          </div>

          <div className="flex items-center gap-2">
            <label className="flex items-center gap-2 text-[10px] text-zinc-300 border border-zinc-800 bg-black px-2 py-1">
              <span>BLUR: {blurRadius}px</span>
              <input
                type="range"
                min="4"
                max="40"
                value={blurRadius}
                onChange={(e) => setBlurRadius(Number(e.target.value))}
                className="w-20 accent-sky-500"
              />
            </label>
            <button
              onClick={() => setBoxes((prev) => prev.slice(0, -1))}
              disabled={boxes.length === 0}
              className="px-2 py-1 border border-zinc-700 bg-zinc-900 text-zinc-300 text-[10px] disabled:opacity-40"
            >
              UNDO
            </button>
            <button
              onClick={() => setBoxes([])}
              disabled={boxes.length === 0}
              className="px-2 py-1 border border-zinc-700 bg-zinc-900 text-zinc-300 text-[10px] disabled:opacity-40 flex items-center gap-1"
            >
              <Trash2 className="w-3 h-3" />
              CLEAR
            </button>
            <button
              onClick={handleSave}
              disabled={saving}
              className="px-3 py-1 bg-emerald-800 hover:bg-emerald-700 border border-emerald-500 text-white font-bold text-[11px] flex items-center gap-1.5"
            >
              {saving ? <RefreshCw className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
              {saving ? 'MERENDER...' : 'SIMPAN_BLUR'}
            </button>
            <button
              onClick={onClose}
              className="p-1 border border-zinc-800 hover:bg-zinc-800 text-zinc-300"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="px-4 py-2 border-b border-zinc-850 bg-black text-[11px] text-zinc-400">
          Klik dan drag di atas gambar untuk menambahkan area blur sensitif (email, nominal, token, PII). Klik tanda × pada kotak untuk menghapus area blur.
        </div>

        <div className="flex-1 overflow-auto p-4 flex items-center justify-center bg-black">
          <div
            ref={containerRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={handlePointerUp}
            className="relative inline-block select-none cursor-crosshair border border-zinc-700"
          >
            <img
              src={imgUrl}
              alt="Redaction Target"
              draggable={false}
              className="block max-w-full max-h-[68vh] object-contain pointer-events-none"
            />

            {boxes.map((box) => (
              <div
                key={box.id}
                style={{
                  left: `${box.x * 100}%`,
                  top: `${box.y * 100}%`,
                  width: `${box.w * 100}%`,
                  height: `${box.h * 100}%`,
                  backdropFilter: `blur(${Math.max(4, Math.round((box.blurRadius || 14) / 2))}px)`
                }}
                onPointerDown={(e) => e.stopPropagation()}
                className="absolute border-2 border-sky-400 bg-slate-900/55 flex items-start justify-end p-0.5"
              >
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setBoxes((prev) => prev.filter((item) => item.id !== box.id));
                  }}
                  className="bg-red-700 hover:bg-red-600 text-white text-[10px] leading-none px-1 py-0.5 font-bold"
                  title="Hapus kotak blur ini"
                >
                  ×
                </button>
              </div>
            ))}

            {draftBox && draftBox.w > 0 && draftBox.h > 0 && (
              <div
                style={{
                  left: `${draftBox.x * 100}%`,
                  top: `${draftBox.y * 100}%`,
                  width: `${draftBox.w * 100}%`,
                  height: `${draftBox.h * 100}%`
                }}
                className="absolute border-2 border-dashed border-amber-400 bg-amber-500/20 pointer-events-none"
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
