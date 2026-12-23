import React, { useEffect, useRef, useState } from 'react';
import { Check, RotateCw, RefreshCw, X, ZoomIn, ZoomOut } from 'lucide-react';

interface ProfilePhotoCropModalProps {
  imageSrc: string;
  onCancel: () => void;
  onConfirm: (croppedBlob: Blob) => void;
}

const CROP_VIEW_SIZE = 280;
const EXPORT_SIZE = 440;

export function ProfilePhotoCropModal({
  imageSrc,
  onCancel,
  onConfirm,
}: ProfilePhotoCropModalProps) {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; startOx: number; startOy: number } | null>(
    null,
  );
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    setZoom(1);
    setRotation(0);
    setOffset({ x: 0, y: 0 });
  }, [imageSrc]);

  const rotatedSwapped = rotation % 180 !== 0;
  const effW = rotatedSwapped ? naturalSize.h : naturalSize.w;
  const effH = rotatedSwapped ? naturalSize.w : naturalSize.h;
  const baseScale =
    effW > 0 && effH > 0 ? Math.max(CROP_VIEW_SIZE / effW, CROP_VIEW_SIZE / effH) : 1;
  const totalScale = baseScale * zoom;

  function clampOffset(nx: number, ny: number, nextZoom = zoom, nextRot = rotation) {
    const swapped = nextRot % 180 !== 0;
    const w = swapped ? naturalSize.h : naturalSize.w;
    const h = swapped ? naturalSize.w : naturalSize.h;
    if (!w || !h) return { x: 0, y: 0 };
    const bScale = Math.max(CROP_VIEW_SIZE / w, CROP_VIEW_SIZE / h);
    const drawnW = w * bScale * nextZoom;
    const drawnH = h * bScale * nextZoom;
    const maxX = Math.max(0, (drawnW - CROP_VIEW_SIZE) / 2);
    const maxY = Math.max(0, (drawnH - CROP_VIEW_SIZE) / 2);
    return {
      x: Math.max(-maxX, Math.min(maxX, nx)),
      y: Math.max(-maxY, Math.min(maxY, ny)),
    };
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      startOx: offset.x,
      startOy: offset.y,
    };
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragging || !dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setOffset(clampOffset(dragStartRef.current.startOx + dx, dragStartRef.current.startOy + dy));
  }

  function handlePointerUp(e: React.PointerEvent<HTMLDivElement>) {
    if (dragging) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setDragging(false);
    dragStartRef.current = null;
  }

  function handleConfirm() {
    const img = imgRef.current;
    if (!img || !naturalSize.w || !naturalSize.h) return;
    setExporting(true);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = EXPORT_SIZE;
      canvas.height = EXPORT_SIZE;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const ratio = EXPORT_SIZE / CROP_VIEW_SIZE;
      ctx.fillStyle = '#0B141A';
      ctx.fillRect(0, 0, EXPORT_SIZE, EXPORT_SIZE);

      ctx.save();
      ctx.translate(EXPORT_SIZE / 2 + offset.x * ratio, EXPORT_SIZE / 2 + offset.y * ratio);
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.scale(totalScale * ratio, totalScale * ratio);
      ctx.drawImage(img, -naturalSize.w / 2, -naturalSize.h / 2, naturalSize.w, naturalSize.h);
      ctx.restore();

      canvas.toBlob(
        (blob) => {
          setExporting(false);
          if (blob) {
            onConfirm(blob);
          }
        },
        'image/jpeg',
        0.86,
      );
    } catch {
      setExporting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[70] bg-black/95 text-white flex flex-col">
      <div className="h-14 px-4 flex items-center justify-between border-b border-white/10 shrink-0">
        <button
          type="button"
          onClick={onCancel}
          className="w-10 h-10 rounded-full hover:bg-white/10 flex items-center justify-center cursor-pointer"
          aria-label="Cancel crop"
        >
          <X className="w-5 h-5" />
        </button>
        <div className="text-sm font-semibold">Move and Scale Profile Photo</div>
        <button
          type="button"
          onClick={() => {
            setZoom(1);
            setRotation(0);
            setOffset({ x: 0, y: 0 });
          }}
          title="Reset position"
          className="w-10 h-10 rounded-full hover:bg-white/10 flex items-center justify-center cursor-pointer"
        >
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 flex flex-col items-center justify-center p-4 gap-5 select-none">
        <div
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          style={{ width: CROP_VIEW_SIZE, height: CROP_VIEW_SIZE }}
          className="relative rounded-2xl overflow-hidden bg-[#111B21] touch-none cursor-grab active:cursor-grabbing shadow-2xl border border-white/15"
        >
          <img
            ref={imgRef}
            src={imageSrc}
            alt="Crop preview"
            onLoad={(e) => {
              const target = e.currentTarget;
              setNaturalSize({ w: target.naturalWidth, h: target.naturalHeight });
            }}
            draggable={false}
            style={{
              width: naturalSize.w || 'auto',
              height: naturalSize.h || 'auto',
              maxWidth: 'none',
              maxHeight: 'none',
              position: 'absolute',
              left: '50%',
              top: '50%',
              transform: `translate(-50%, -50%) translate(${offset.x}px, ${offset.y}px) rotate(${rotation}deg) scale(${totalScale})`,
              transformOrigin: 'center center',
            }}
          />

          {/* Circular WhatsApp Crop Guide Overlay */}
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              boxShadow: 'inset 0 0 0 9999px rgba(0, 0, 0, 0.52)',
              borderRadius: '9999px',
            }}
          />
          <div className="pointer-events-none absolute inset-0 rounded-full border-2 border-[#25D366]/90" />

          {dragging && (
            <div className="pointer-events-none absolute inset-0 rounded-full overflow-hidden opacity-45">
              <div className="absolute left-1/3 top-0 bottom-0 w-px bg-white" />
              <div className="absolute left-2/3 top-0 bottom-0 w-px bg-white" />
              <div className="absolute top-1/3 left-0 right-0 h-px bg-white" />
              <div className="absolute top-2/3 left-0 right-0 h-px bg-white" />
            </div>
          )}
        </div>

        <p className="text-xs text-slate-300 text-center">
          ছবি টেনে পজিশন ঠিক করুন এবং নিচের স্লাইডার দিয়ে জুম মিলিয়ে নিন
        </p>

        {/* Controls */}
        <div className="w-full max-w-xs space-y-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                const next = Math.max(1, Number((zoom - 0.15).toFixed(2)));
                setZoom(next);
                setOffset((o) => clampOffset(o.x, o.y, next));
              }}
              className="p-1.5 rounded-full hover:bg-white/10 cursor-pointer"
              aria-label="Zoom out"
            >
              <ZoomOut className="w-4 h-4 text-slate-300" />
            </button>
            <input
              type="range"
              min={1}
              max={3}
              step={0.02}
              value={zoom}
              onChange={(e) => {
                const next = Number(e.target.value);
                setZoom(next);
                setOffset((o) => clampOffset(o.x, o.y, next));
              }}
              className="flex-1 accent-[#25D366] cursor-pointer"
            />
            <button
              type="button"
              onClick={() => {
                const next = Math.min(3, Number((zoom + 0.15).toFixed(2)));
                setZoom(next);
                setOffset((o) => clampOffset(o.x, o.y, next));
              }}
              className="p-1.5 rounded-full hover:bg-white/10 cursor-pointer"
              aria-label="Zoom in"
            >
              <ZoomIn className="w-4 h-4 text-slate-300" />
            </button>
          </div>

          <div className="flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                const nextRot = (rotation + 90) % 360;
                setRotation(nextRot);
                setOffset((o) => clampOffset(o.x, o.y, zoom, nextRot));
              }}
              className="px-4 py-2 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span>Rotate 90°</span>
            </button>
          </div>
        </div>
      </div>

      <div className="p-4 border-t border-white/10 flex items-center justify-between gap-3 max-w-md w-full mx-auto">
        <button
          type="button"
          onClick={onCancel}
          className="flex-1 py-2.5 rounded-full border border-white/25 text-sm font-semibold hover:bg-white/10 cursor-pointer"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={exporting || !naturalSize.w}
          onClick={handleConfirm}
          className="flex-1 py-2.5 rounded-full bg-[#25D366] hover:bg-[#1fb857] text-[#111B21] text-sm font-bold flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
        >
          <Check className="w-4 h-4 stroke-[2.5]" />
          <span>{exporting ? 'Saving...' : 'Done'}</span>
        </button>
      </div>
    </div>
  );
}
