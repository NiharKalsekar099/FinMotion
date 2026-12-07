import type {ThemeMode} from '../pipeline/lesson';

export type Palette = {
  bg: string;
  bgSubtle: string;
  grid: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  text: string;
  muted: string;
  accent: string;
  accentSoft: string;
  positive: string;
  positiveSoft: string;
  negative: string;
  negativeSoft: string;
  highlight: string;
  highlightSoft: string;
  captionBg: string;
  captionText: string;
};

export const PALETTES: Record<ThemeMode, Palette> = {
  dark: {
    bg: '#090D16',
    bgSubtle: '#0E1525',
    grid: 'rgba(148, 163, 184, 0.07)',
    surface: '#121B2E',
    surfaceAlt: '#18243D',
    border: '#233252',
    text: '#F8FAFC',
    muted: '#94A3B8',
    accent: '#38BDF8',
    accentSoft: 'rgba(56, 189, 248, 0.14)',
    positive: '#34D399',
    positiveSoft: 'rgba(52, 211, 153, 0.15)',
    negative: '#FB7185',
    negativeSoft: 'rgba(251, 113, 133, 0.15)',
    highlight: '#FBBF24',
    highlightSoft: 'rgba(251, 191, 36, 0.16)',
    captionBg: 'rgba(9, 13, 22, 0.92)',
    captionText: '#F8FAFC',
  },
  light: {
    bg: '#F6F1E7',
    bgSubtle: '#EFE7D8',
    grid: 'rgba(15, 23, 42, 0.055)',
    surface: '#FFFFFF',
    surfaceAlt: '#F9F5EE',
    border: '#DDD3C0',
    text: '#0F172A',
    muted: '#475569',
    accent: '#2563EB',
    accentSoft: 'rgba(37, 99, 235, 0.11)',
    positive: '#059669',
    positiveSoft: 'rgba(5, 150, 105, 0.12)',
    negative: '#E11D48',
    negativeSoft: 'rgba(225, 29, 72, 0.12)',
    highlight: '#D97706',
    highlightSoft: 'rgba(217, 119, 6, 0.14)',
    captionBg: 'rgba(15, 23, 42, 0.92)',
    captionText: '#FFFBEB',
  },
};

export const FONT_SANS = "'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, Arial, sans-serif";
export const FONT_MONO = "'JetBrains Mono', 'Cascadia Code', Consolas, monospace";
