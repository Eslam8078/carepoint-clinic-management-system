import type { UiPreferences } from '../types';

export const defaultPreferences: UiPreferences = {
  theme: 'light',
  density: 'comfortable',
  reduceMotion: false,
  accent: 'teal',
};

export function readUiPreferences(): UiPreferences {
  try {
    return {
      ...defaultPreferences,
      ...(JSON.parse(localStorage.getItem('carepoint_preferences') || '{}') as Partial<UiPreferences>),
    };
  } catch {
    return defaultPreferences;
  }
}

export function applyUiPreferences(preferences: UiPreferences): void {
  document.documentElement.dataset.theme = preferences.theme;
  document.documentElement.dataset.density = preferences.density;
  document.documentElement.dataset.motion = preferences.reduceMotion ? 'reduce' : 'full';
  document.documentElement.dataset.accent = preferences.accent;
}
