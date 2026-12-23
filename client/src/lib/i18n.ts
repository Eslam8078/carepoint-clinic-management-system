export type Lang = 'en' | 'ar';
const dict = {
  en: {
    welcome: 'Welcome back', create: 'Create your account', email: 'Email address', password: 'Password', fullName: 'Full name',
    signIn: 'Sign in', createBtn: 'Create account', wait: 'Please wait…', chooseClinic: 'Choose your clinic',
    chooseClinicHint: 'Your account belongs to more than one clinic.', continue: 'Continue', noClinic: 'Your account is not a member of any clinic yet.',
    forgot: 'Forgot your password?', newPatient: 'New patient? Create an account', haveAccount: 'Already registered? Sign in', language: 'العربية',
    signOut: 'Sign out', switchClinic: 'Switch clinic',
  },
  ar: {
    welcome: 'مرحباً بعودتك', create: 'أنشئ حسابك', email: 'البريد الإلكتروني', password: 'كلمة المرور', fullName: 'الاسم الكامل',
    signIn: 'تسجيل الدخول', createBtn: 'إنشاء حساب', wait: 'يرجى الانتظار…', chooseClinic: 'اختر العيادة',
    chooseClinicHint: 'حسابك ينتمي لأكثر من عيادة.', continue: 'متابعة', noClinic: 'حسابك ليس عضواً في أي عيادة بعد.',
    forgot: 'نسيت كلمة المرور؟', newPatient: 'مريض جديد؟ أنشئ حساباً', haveAccount: 'لديك حساب؟ سجّل الدخول', language: 'English',
    signOut: 'تسجيل الخروج', switchClinic: 'تغيير العيادة',
  },
} as const;
export type Key = keyof typeof dict.en;
export const t = (lang: Lang, key: Key): string => dict[lang][key];
import { AR } from './ar';
let current: Lang = (() => { try { return localStorage.getItem('carepoint_lang') === 'ar' ? 'ar' : 'en'; } catch { return 'en'; } })();
const listeners = new Set<() => void>();
/** Translate an English UI string. Falls back to the English text when no Arabic entry exists. */
export function tr(en: string): string { return current === 'ar' ? (AR[en] ?? en) : en; }
/** Pick the Arabic value of a bilingual record field when the UI is Arabic and the value exists. */
export function trValue(en?: string | null, ar?: string | null): string { return current === 'ar' && ar ? ar : (en ?? ''); }
/** Locale used for dates and times. Arabic keeps Latin digits so a time reads 09:00 ص rather than ٠٩:٠٠. */
const dateLocale = (): string | undefined => (current === 'ar' ? 'ar-EG-u-nu-latn' : undefined);
/** Time of day in the reader's language, e.g. 09:00 ص. */
export function fmtTime(value: string | number | Date): string { return new Date(value).toLocaleTimeString(dateLocale(), { hour: '2-digit', minute: '2-digit' }); }
/** Date only, in the reader's language. */
export function fmtDate(value: string | number | Date): string { return new Date(value).toLocaleDateString(dateLocale()); }
/** Date and time together, in the reader's language. */
export function fmtDateTime(value: string | number | Date): string { return new Date(value).toLocaleString(dateLocale(), { dateStyle: 'short', timeStyle: 'short' }); }
/** A calendar day written the way the reader says it: "بكرة · 23/12/2026" or "Tomorrow · 23/12/2026". Day first in both languages. */
export function fmtDayLabel(value: string | number | Date): string {
  const raw = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? (() => { const [y, m, d] = value.split('-').map(Number); return new Date(y, m - 1, d); })()
    : new Date(value);
  if (Number.isNaN(raw.getTime())) return '';
  const dayStart = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((dayStart(raw) - dayStart(new Date())) / 86400000);
  const words = current === 'ar' ? ['النهاردة', 'بكرة', 'بعد بكرة'] : ['Today', 'Tomorrow', 'In two days'];
  const word = diff >= 0 && diff <= 2 ? words[diff] : raw.toLocaleDateString(dateLocale(), { weekday: 'long' });
  // A month name, never a bare number: the native date box beside this prints in the device locale, so a
  // numeric hint could contradict it (12/24/2026 above, 24/12/2026 below). Words cannot be misread either way.
  const pretty = raw.toLocaleDateString(current === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  return `${word} · ${pretty}`;
}
export function getLang(): Lang { return current; }
export function subscribeLang(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }
export function readLang(): Lang { try { return localStorage.getItem('carepoint_lang') === 'ar' ? 'ar' : 'en'; } catch { return 'en'; } }
export function applyLang(lang: Lang) {
  current = lang; listeners.forEach((f) => f());
  try { localStorage.setItem('carepoint_lang', lang); } catch { /* ignore */ }
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
}
