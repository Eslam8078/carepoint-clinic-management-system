import { describe, expect, it } from 'vitest';
import { AR } from './ar';
import { applyLang, tr } from './i18n';

// Raw source text of every UI file, so the test can find each tr('...') call.
const sources = import.meta.glob<string>(['../**/*.tsx', '!../**/*.test.tsx'], { query: '?raw', import: 'default', eager: true });

describe('Arabic / English', () => {
  it('has an Arabic translation for every tr() string used in the UI', () => {
    const used = new Set<string>();
    for (const text of Object.values(sources) as string[]) {
      for (const match of text.matchAll(/\btr\('((?:[^'\\]|\\.)*)'\)/g)) used.add(match[1].replace(/\\'/g, "'"));
    }
    const missing = [...used].filter((key) => !AR[key]);
    expect(used.size).toBeGreaterThan(300);
    expect(missing).toEqual([]);
  });

  it('switches text and page direction', () => {
    applyLang('ar');
    expect(tr('Patients')).toBe('المرضى');
    expect(document.documentElement.dir).toBe('rtl');
    applyLang('en');
    expect(tr('Patients')).toBe('Patients');
    expect(document.documentElement.dir).toBe('ltr');
  });
});
