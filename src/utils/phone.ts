const BD_MOBILE_REGEX = /^\+8801[3-9]\d{8}$/;
const INTL_MOBILE_REGEX = /^\+[1-9]\d{7,14}$/;

const BENGALI_DIGITS = '০১২৩৪৫৬৭৮৯';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

export function toAsciiDigits(raw: string): string {
  return raw
    .replace(/[০-৯]/g, (ch) => String(BENGALI_DIGITS.indexOf(ch)))
    .replace(/[٠-٩]/g, (ch) => String(ARABIC_DIGITS.indexOf(ch)));
}

export function normalizeBDPhone(raw: string): string | null {
  const ascii = toAsciiDigits(String(raw || ''));
  const cleaned = ascii.replace(/[\s\-().]/g, '');
  if (!cleaned) return null;

  // Normalize Bangladeshi mobile numbers first
  let bdCandidate = cleaned;
  if (bdCandidate.startsWith('00880')) {
    bdCandidate = `+${bdCandidate.slice(2)}`;
  } else if (bdCandidate.startsWith('+880')) {
    // Already has +880
  } else if (bdCandidate.startsWith('880')) {
    bdCandidate = `+${bdCandidate}`;
  } else if (bdCandidate.startsWith('01') && bdCandidate.length === 11) {
    bdCandidate = `+88${bdCandidate}`;
  } else if (bdCandidate.startsWith('1') && bdCandidate.length === 10) {
    bdCandidate = `+880${bdCandidate}`;
  }
  if (BD_MOBILE_REGEX.test(bdCandidate)) {
    return bdCandidate;
  }

  // Allow any valid international / other phone number (8-15 digits) so anyone on any phone can log in
  let intlCandidate = cleaned;
  if (intlCandidate.startsWith('00')) {
    intlCandidate = `+${intlCandidate.slice(2)}`;
  } else if (!intlCandidate.startsWith('+')) {
    if (/^\d{8,15}$/.test(intlCandidate)) {
      intlCandidate = `+${intlCandidate}`;
    } else {
      return null;
    }
  }
  return INTL_MOBILE_REGEX.test(intlCandidate) ? intlCandidate : null;
}

export function formatBDPhoneDisplay(phone: string): string {
  const normalized = normalizeBDPhone(phone);
  if (!normalized) return phone;
  if (BD_MOBILE_REGEX.test(normalized)) {
    // +8801712345678 -> +880 1712-345678
    const local = normalized.slice(4); // 1712345678
    return `+880 ${local.slice(0, 4)}-${local.slice(4)}`;
  }
  return normalized;
}

export function getBDOperatorName(phone: string): string {
  const normalized = normalizeBDPhone(phone);
  if (!normalized) return 'Mobile';
  if (!BD_MOBILE_REGEX.test(normalized)) return 'International';
  const prefix = normalized.slice(4, 7);
  switch (prefix) {
    case '17':
    case '13':
      return 'Grameenphone';
    case '18':
      return 'Robi';
    case '16':
      return 'Airtel';
    case '19':
    case '14':
      return 'Banglalink';
    case '15':
      return 'Teletalk';
    default:
      return 'Bangladesh Mobile';
  }
}

export function formatTimeShort(ts: number): string {
  const d = new Date(ts);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

export function formatRelativeLastSeen(ts: number | null): string {
  if (!ts) return '';
  const d = new Date(ts);
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const yesterdayStart = todayStart - 24 * 60 * 60 * 1000;

  if (ts >= todayStart) {
    return `last seen today at ${formatTimeShort(ts)}`;
  }
  if (ts >= yesterdayStart) {
    return `last seen yesterday at ${formatTimeShort(ts)}`;
  }
  if (d.getFullYear() !== now.getFullYear()) {
    return `last seen ${d.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })} at ${formatTimeShort(ts)}`;
  }
  return `last seen ${d.toLocaleDateString([], { day: 'numeric', month: 'short' })} at ${formatTimeShort(ts)}`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatDuration(seconds?: number): string {
  if (!seconds || seconds <= 0) return '00:00';
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
