import React from 'react';

function hashBit(value: string, r: number, c: number): boolean {
  let h = 2166136261 ^ (r * 31 + c * 17);
  for (let i = 0; i < value.length; i += 1) {
    h ^= value.charCodeAt(i) + i * 13;
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 7) < 3;
}

function isFinderModule(r: number, c: number, size: number): boolean | null {
  const corners: Array<[number, number]> = [
    [0, 0],
    [0, size - 7],
    [size - 7, 0],
  ];
  for (const [cr, cc] of corners) {
    const dr = r - cr;
    const dc = c - cc;
    if (dr >= 0 && dr < 7 && dc >= 0 && dc < 7) {
      if (dr === 0 || dr === 6 || dc === 0 || dc === 6) return true;
      if (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4) return true;
      return false;
    }
  }
  return null;
}

export function QrCodeVisual({
  value,
  size = 176,
  className = '',
}: {
  value: string;
  size?: number;
  className?: string;
}) {
  const grid = 21;
  const cells: React.ReactNode[] = [];
  for (let r = 0; r < grid; r += 1) {
    for (let c = 0; c < grid; c += 1) {
      const finder = isFinderModule(r, c, grid);
      const dark = finder !== null ? finder : hashBit(value, r, c);
      if (dark) {
        cells.push(<rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} rx={0.12} />);
      }
    }
  }

  return (
    <div
      className={`inline-flex items-center justify-center p-3 rounded-2xl bg-white border border-slate-200 ${className}`}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${grid} ${grid}`}
        className="text-slate-900 fill-current"
        role="img"
        aria-label={`QR Code for ${value}`}
      >
        {cells}
      </svg>
    </div>
  );
}
