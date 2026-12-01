import React from 'react';
import { X } from 'lucide-react';
import { resolveAssetUrl } from '../api/client.js';

export default function StepPreviewModal({ step, folder, imageVersion, onZoomImage, onClose }) {
  if (!step || !folder) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="border border-zinc-700 bg-zinc-950 w-full max-w-3xl p-4 space-y-3 shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-800 pb-2">
          <span className="font-bold text-zinc-100">
            LANGKAH #{step.step} - {step.aiTitle || step.label}
          </span>
          <button onClick={onClose} className="p-1 text-zinc-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <img
            src={resolveAssetUrl(`/recordings/${folder}/${step.actionFile}`, imageVersion)}
            alt="Aksi"
            className="w-full border border-zinc-850 cursor-zoom-in"
            onClick={() => onZoomImage(resolveAssetUrl(`/recordings/${folder}/${step.actionFile}`, imageVersion))}
          />
          {step.resultFile ? (
            <img
              src={resolveAssetUrl(`/recordings/${folder}/${step.resultFile}`, imageVersion)}
              alt="Hasil"
              className="w-full border border-zinc-850 cursor-zoom-in"
              onClick={() => onZoomImage(resolveAssetUrl(`/recordings/${folder}/${step.resultFile}`, imageVersion))}
            />
          ) : (
            <div className="border border-zinc-850 flex items-center justify-center text-zinc-600">
              Tidak ada foto hasil
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
