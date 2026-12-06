"use client";
/* eslint-disable @next/next/no-img-element -- previewing user-provided data URLs */

import { Download, X } from "lucide-react";
import { useEffect } from "react";
import { createPortal } from "react-dom";

export function ImageLightbox({ src, alt, downloadName, onClose }: { src: string | null; alt?: string; downloadName?: string; onClose: () => void }) {
  useEffect(() => {
    if (!src) return;
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [src, onClose]);

  if (!src) return null;
  return createPortal(<div role="dialog" aria-modal="true" aria-label="Просмотр изображения" className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/80 p-4" onClick={onClose}>
    {downloadName ? <a href={src} download={downloadName} aria-label="Скачать изображение" title="Скачать" className="absolute right-16 top-4 cursor-pointer rounded-full bg-white/10 p-2 text-white hover:bg-white/20"><Download className="size-5" /></a> : null}
    <button type="button" aria-label="Закрыть просмотр" className="absolute right-4 top-4 cursor-pointer rounded-full bg-white/10 p-2 text-white hover:bg-white/20"><X className="size-5" /></button>
    <img src={src} alt={alt ?? ""} className="max-h-[90vh] max-w-[92vw] rounded-lg object-contain shadow-2xl" onClick={(event) => event.stopPropagation()} />
  </div>, document.body);
}
