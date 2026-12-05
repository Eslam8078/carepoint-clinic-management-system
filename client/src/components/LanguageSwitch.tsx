import { Languages } from 'lucide-react';
import { applyLang, getLang, tr } from '../lib/i18n';

/** Toggles English / Arabic. Switching also flips the page direction (LTR / RTL). */
export default function LanguageSwitch() {
  const next = getLang() === 'en' ? 'ar' : 'en';
  return <button type="button" className="secondary-btn" onClick={() => applyLang(next)} aria-label={tr('Language')}>
    <Languages size={16}/> {next === 'ar' ? 'العربية' : 'English'}
  </button>;
}
