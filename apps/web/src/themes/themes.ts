import type { ThemeId } from '@lp/shared';

export interface ThemeMeta {
  id: ThemeId;
  name: string;
  tagline: string;
  swatches: string[];
  dark: boolean;
}

export const THEMES: ThemeMeta[] = [
  { id: 'dusk', name: 'Editorial Dusk', tagline: 'Calm, sleek and sunlit', swatches: ['#4c1d95', '#f3e8ff', '#f59e0b', '#faf5ff', '#ffffff'], dark: false },
  { id: 'dusk-dark', name: 'Editorial Dusk Dark', tagline: 'Twilight, calm and focused', swatches: ['#a855f7', '#2e1065', '#fcd34d', '#1e293b', '#0f172a'], dark: true },
  { id: 'cars', name: 'Cars', tagline: 'Bold, fast and adventurous', swatches: ['#d42c20', '#ff8a1f', '#ffd23f', '#1f2228', '#141519'], dark: true },
  { id: 'goals', name: 'Goals', tagline: 'Dream big, climb higher', swatches: ['#7c3aed', '#c4b5fd', '#e0b341', '#fbf7ff', '#ec4899'], dark: false },
  { id: 'sports', name: 'Sports', tagline: 'Energetic and game-ready', swatches: ['#0057d9', '#22c55e', '#f97316', '#facc15', '#0b1a33'], dark: false },
  { id: 'colourful', name: 'Colourful', tagline: 'Cheerful rainbow vibes', swatches: ['#ec4899', '#fb923c', '#facc15', '#2dd4bf', '#8b5cf6'], dark: false },
  { id: 'balloons', name: 'Hot Air Balloons', tagline: 'Peaceful skies and sunrise', swatches: ['#7cc4f5', '#ffb38a', '#b69cff', '#ff8fb1', '#fff3ea'], dark: false },
  { id: 'techie', name: 'Techie', tagline: 'Neon circuits and glass', swatches: ['#00d1ff', '#b46bff', '#39ff88', '#101934', '#060a18'], dark: true },
];

export const DEFAULT_THEME: ThemeId = 'dusk';

/** Unset/null/unknown theme falls back to Editorial Dusk; an explicit choice is kept. */
export function resolveTheme(id: unknown): ThemeId {
  return THEMES.some((t) => t.id === id) ? (id as ThemeId) : DEFAULT_THEME;
}

export function applyTheme(id: ThemeId) {
  id = resolveTheme(id);
  document.documentElement.dataset.theme = id;
  const meta = document.querySelector('meta[name="theme-color"]');
  const t = THEMES.find((x) => x.id === id);
  if (meta && t) meta.setAttribute('content', t.swatches[0]!);
  try {
    localStorage.setItem('lp-theme', id);
  } catch {
    /* storage unavailable */
  }
}
