/** The clinic the signed-in person is working in: its public details and the currency money is shown in. */
export type ClinicInfo = {
  name: string;
  slug: string;
  timezone?: string;
  phone?: string;
  email?: string;
  address?: string;
  settings?: { currency?: string; aboutText?: string; aboutTextAr?: string };
};

let current: ClinicInfo | null = null;

export const setClinicInfo = (clinic: ClinicInfo | null) => { current = clinic; };
export const getClinicInfo = () => current;
export const getCurrency = () => current?.settings?.currency ?? 'EGP';

/** Money always carries its currency, e.g. 250.00 EGP. */
export function money(value: number | string | null | undefined): string {
  const amount = Number(value ?? 0);
  return `${(Number.isFinite(amount) ? amount : 0).toFixed(2)} ${getCurrency()}`;
}

/** Link to the public About page of the current clinic. */
export function aboutHref(): string {
  return current?.slug ? `/about?clinic=${encodeURIComponent(current.slug)}` : '/about';
}
