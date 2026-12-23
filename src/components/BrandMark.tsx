import React from 'react';
import { APP_ICON_ASSETS, type AppSkinMode } from '../utils/themeSkin';

export function BrandMark({
  className = 'w-9 h-9',
  skin = 'purple-blue',
  variant = 'icon',
}: {
  className?: string;
  skin?: AppSkinMode;
  variant?: 'emblem' | 'icon';
}) {
  if (variant === 'icon') {
    const hasCustomRadius = /\brounded(?:-[^\s]+)?\b/.test(className);
    return (
      <img
        src={APP_ICON_ASSETS[skin]}
        alt="Mishkat Wire Chat"
        referrerPolicy="no-referrer"
        className={`${hasCustomRadius ? '' : 'rounded-2xl'} object-cover shadow-lg ${className}`.trim()}
      />
    );
  }

  const gradId = skin === 'black-gold' ? 'mwGoldGrad' : 'mwCosmicGrad';
  const rimId = skin === 'black-gold' ? 'mwGoldRim' : 'mwCosmicRim';

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={rimId} x1="4" y1="4" x2="60" y2="60" gradientUnits="userSpaceOnUse">
          {skin === 'black-gold' ? (
            <>
              <stop offset="0%" stopColor="#FDE68A" />
              <stop offset="50%" stopColor="#F59E0B" />
              <stop offset="100%" stopColor="#B45309" />
            </>
          ) : (
            <>
              <stop offset="0%" stopColor="#D946EF" />
              <stop offset="50%" stopColor="#8B5CF6" />
              <stop offset="100%" stopColor="#06B6D4" />
            </>
          )}
        </linearGradient>
        <linearGradient id={gradId} x1="16" y1="18" x2="48" y2="50" gradientUnits="userSpaceOnUse">
          {skin === 'black-gold' ? (
            <>
              <stop offset="0%" stopColor="#FEF3C7" />
              <stop offset="55%" stopColor="#FBBF24" />
              <stop offset="100%" stopColor="#D97706" />
            </>
          ) : (
            <>
              <stop offset="0%" stopColor="#E879F9" />
              <stop offset="52%" stopColor="#818CF8" />
              <stop offset="100%" stopColor="#22D3EE" />
            </>
          )}
        </linearGradient>
      </defs>
      <circle
        cx="32"
        cy="32"
        r="29"
        fill={skin === 'black-gold' ? '#090807' : '#060816'}
        stroke={`url(#${rimId})`}
        strokeWidth="2.8"
      />
      {/* Crown */}
      <path
        d="M21 21L24.8 13.5L32 18.2L39.2 13.5L43 21H21Z"
        fill={`url(#${gradId})`}
        stroke="#F8FAFC"
        strokeOpacity="0.85"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
      {/* MW Monogram */}
      <path
        d="M15.5 44V26.5L24.5 36.2L31.5 26.5V44"
        stroke="#F8FAFC"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M29.5 27.5L36.2 44L41.8 33.5L47.5 44V26.5"
        stroke={`url(#${gradId})`}
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

interface AvatarProps {
  name: string;
  avatarUrl?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  isOnline?: boolean;
  ring?: 'none' | 'neon' | 'gold' | 'muted';
  className?: string;
}

const SIZE_MAP = {
  xs: 'w-8 h-8 text-xs',
  sm: 'w-10 h-10 text-sm',
  md: 'w-12 h-12 text-base',
  lg: 'w-14 h-14 text-lg',
  xl: 'w-24 h-24 text-2xl',
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 0 || !parts[0]) return 'MW';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function Avatar({
  name,
  avatarUrl,
  size = 'md',
  isOnline = false,
  ring = 'neon',
  className = '',
}: AvatarProps) {
  const [imgError, setImgError] = React.useState(false);

  React.useEffect(() => {
    setImgError(false);
  }, [avatarUrl]);

  const ringWrapper =
    ring === 'neon'
      ? 'p-[2px] rounded-full bg-gradient-to-tr from-fuchsia-500 via-violet-500 to-cyan-400 shadow-[0_0_12px_rgba(139,92,246,0.45)]'
      : ring === 'gold'
        ? 'p-[2px] rounded-full bg-gradient-to-tr from-amber-200 via-amber-500 to-yellow-600 shadow-[0_0_12px_rgba(245,158,11,0.45)]'
        : ring === 'muted'
          ? 'p-[2px] rounded-full bg-slate-600/70'
          : '';

  return (
    <div className={`relative inline-flex shrink-0 ${className}`}>
      <div className={ringWrapper}>
        {avatarUrl && !imgError ? (
          <img
            src={avatarUrl}
            alt={name}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className={`${SIZE_MAP[size]} rounded-full object-cover bg-[#0A0E24]`}
          />
        ) : (
          <div
            className={`${SIZE_MAP[size]} rounded-full bg-gradient-to-br from-[#191E46] to-[#0A0D22] text-cyan-200 font-bold flex items-center justify-center select-none`}
          >
            {getInitials(name)}
          </div>
        )}
      </div>
      {isOnline && (
        <span
          title="Online"
          className="absolute bottom-0.5 right-0.5 w-3.5 h-3.5 rounded-full bg-[#22C55E] ring-2 ring-[#070A19] shadow-[0_0_8px_rgba(34,197,94,0.85)]"
        />
      )}
    </div>
  );
}
