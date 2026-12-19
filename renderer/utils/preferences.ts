export type UiTheme = 'light' | 'dark';
export type UiFontSize = 'small' | 'normal' | 'large';
export type UiDensity = 'compact' | 'comfortable';

export interface UiPreferences {
  theme: UiTheme;
  fontSize: UiFontSize;
  density: UiDensity;
  sidebarCompact: boolean;
}

const STORAGE_KEY = 'simpu_ui_preferences_v1';

export const DEFAULT_UI_PREFERENCES: UiPreferences = {
  theme: 'light',
  fontSize: 'small',
  density: 'compact',
  sidebarCompact: false,
};

export function loadUiPreferences(): UiPreferences {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_UI_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<UiPreferences>;
    return {
      theme: parsed.theme === 'dark' ? 'dark' : 'light',
      fontSize:
        parsed.fontSize === 'normal' || parsed.fontSize === 'large' || parsed.fontSize === 'small'
          ? parsed.fontSize
          : DEFAULT_UI_PREFERENCES.fontSize,
      density:
        parsed.density === 'comfortable' || parsed.density === 'compact'
          ? parsed.density
          : DEFAULT_UI_PREFERENCES.density,
      sidebarCompact: Boolean(parsed.sidebarCompact),
    };
  } catch {
    return { ...DEFAULT_UI_PREFERENCES };
  }
}

export function saveUiPreferences(prefs: UiPreferences): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage quota errors
  }
}

export function applyUiPreferences(prefs: UiPreferences): void {
  const root = document.documentElement;
  if (prefs.theme === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
  root.setAttribute('data-font-size', prefs.fontSize);
  root.setAttribute('data-density', prefs.density);
}
