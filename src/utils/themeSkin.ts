import type { UserProfile } from '../types/chat';

export type AppSkinMode = 'purple-blue' | 'black-gold';
export type FontScalePreset = 'small' | 'normal' | 'large';

export const APP_ICON_ASSETS = {
  'purple-blue': '/assets/aistudio/file_000000007d909211b82e646f112feb93_bbd45829.png',
  'black-gold': '/assets/aistudio/file_000000007d909211b82e646f112feb93_bbd45829.png',
} as const;

export const WALLPAPER_ASSETS = {
  'purple-blue': '/src/assets/images/purple_blue_wallpaper_1797292900713.jpg',
  'black-gold': '/src/assets/images/black_gold_wallpaper_1797292901124.jpg',
  cosmic: '/src/assets/images/cosmic_mw_hoodie_art_1797292902301.jpg',
  hero: '/src/assets/images/mishkat_wire_hero_1795916114202.jpg',
} as const;

export function resolveAppSkin(chatTheme?: UserProfile['chatTheme'] | null): AppSkinMode {
  return chatTheme === 'black-gold' ? 'black-gold' : 'purple-blue';
}

export function getShortMwId(user: { id: string; phone: string }): string {
  const digits = user.phone.replace(/\D/g, '').slice(-4) || '7864';
  const year = '2026';
  return `MW${year}-${digits}`;
}

export function getStoredFontScale(): FontScalePreset {
  return 'normal';
}

export function applyFontScale(_preset: FontScalePreset): void {
  try {
    localStorage.setItem('mw_font_scale', 'normal');
  } catch {
    // Ignore
  }
  if (typeof document !== 'undefined') {
    document.documentElement.style.setProperty('--mw-font-scale', '1');
  }
}

export function applySkinDataset(skin: AppSkinMode): void {
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.mwSkin = skin;
  }
}
