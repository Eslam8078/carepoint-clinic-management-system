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
export function readLang(): Lang { try { return localStorage.getItem('carepoint_lang') === 'ar' ? 'ar' : 'en'; } catch { return 'en'; } }
export function applyLang(lang: Lang) {
  try { localStorage.setItem('carepoint_lang', lang); } catch { /* ignore */ }
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
}
