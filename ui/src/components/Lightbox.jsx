import React from 'react';
import { X } from 'lucide-react';

export default function Lightbox({ imageUrl, onClose }) {
  if (!imageUrl) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/90 backdrop-blur-xs flex flex-col items-center justify-center p-4 cursor-zoom-out"
    >
      <div
        className="w-full max-w-5xl flex items-center justify-between pb-3 text-zinc-300 text-xs font-mono select-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2">
          <span className="px-2 py-0.5 border border-zinc-700 bg-zinc-900 text-zinc-200 text-[11px] font-bold">
            FULLSCREEN_ZOOM
          </span>
          <span className="text-zinc-400 text-[11px] truncate max-w-md">
            {imageUrl.split('/').pop()?.split('?')[0]}
          </span>
        </div>
        <button
          onClick={onClose}
          className="px-3 py-1 bg-zinc-800 hover:bg-zinc-700 text-white border border-zinc-600 flex items-center gap-1.5 text-xs font-mono transition rounded-xs shadow-md"
        >
          <X className="w-3.5 h-3.5" />
          TUTUP (ESC / KLIK)
        </button>
      </div>

      <div
        className="relative flex items-center justify-center max-w-full max-h-[86vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <img
          src={imageUrl}
          alt="Zoomed"
          className="max-w-full max-h-[86vh] border border-zinc-700 shadow-2xl object-contain bg-black"
        />
      </div>

      <div className="text-[10px] text-zinc-400 font-mono pt-3">
        Klik area di luar gambar atau tekan ESC untuk kembali
      </div>
    </div>
  );
}
