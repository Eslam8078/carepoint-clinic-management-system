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
export function getLang(): Lang { return current; }
export function subscribeLang(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }
export function readLang(): Lang { try { return localStorage.getItem('carepoint_lang') === 'ar' ? 'ar' : 'en'; } catch { return 'en'; } }
export function applyLang(lang: Lang) {
  current = lang; listeners.forEach((f) => f());
  try { localStorage.setItem('carepoint_lang', lang); } catch { /* ignore */ }
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
}
