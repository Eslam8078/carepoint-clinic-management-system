/**
 * Migration 002: Arabic names for specialties.
 *
 * Specialties used to carry one English name, so an Arabic interface still showed
 * "Cardiology" and "Orthopedics" to patients. The Specialty model now has nameAr and
 * descriptionAr. This migration fills them for the standard specialty names.
 *
 * Safe by design:
 *  - backfill() only writes where nameAr is missing or empty, so an administrator's own
 *    wording is never overwritten and running it twice changes nothing.
 *  - It never deletes or renames anything, and keeps every _id.
 *  - validate() lists the specialties that still have no Arabic name so a clinic can add
 *    them from Admin -> Specialties.
 */
import mongoose from 'mongoose';

const MIGRATION_ID = '002-specialty-arabic-names';

/** The standard names seeded by the app, plus the obvious clinical neighbours. */
export const ARABIC_NAMES: Record<string, { nameAr: string; descriptionAr?: string }> = {
  'Cardiology': { nameAr: 'القلب والأوعية', descriptionAr: 'رعاية القلب وضغط الدم' },
  'Dermatology': { nameAr: 'الجلدية', descriptionAr: 'رعاية الجلد والشعر' },
  'Family Medicine': { nameAr: 'طب الأسرة', descriptionAr: 'فحص عام ومتابعة' },
  'Orthopedics': { nameAr: 'العظام', descriptionAr: 'رعاية العظام والمفاصل' },
  'Pediatrics': { nameAr: 'طب الأطفال', descriptionAr: 'رعاية صحة الأطفال' },
  'Internal Medicine': { nameAr: 'الباطنة', descriptionAr: 'تشخيص وعلاج الأمراض الباطنية' },
  'Gynecology': { nameAr: 'النساء والتوليد', descriptionAr: 'صحة المرأة والحمل' },
  'Ophthalmology': { nameAr: 'العيون', descriptionAr: 'رعاية العيون والنظر' },
  'ENT': { nameAr: 'الأنف والأذن والحنجرة', descriptionAr: 'رعاية الأنف والأذن والحنجرة' },
  'Dentistry': { nameAr: 'الأسنان', descriptionAr: 'صحة الفم والأسنان' },
  'Psychiatry': { nameAr: 'الطب النفسي', descriptionAr: 'الصحة النفسية' },
  'Neurology': { nameAr: 'المخ والأعصاب', descriptionAr: 'رعاية الجهاز العصبي' },
  'Urology': { nameAr: 'المسالك البولية', descriptionAr: 'رعاية المسالك البولية' },
  'Gastroenterology': { nameAr: 'الجهاز الهضمي', descriptionAr: 'رعاية الجهاز الهضمي' },
  'Endocrinology': { nameAr: 'الغدد الصماء', descriptionAr: 'الهرمونات والسكري' },
  'Pulmonology': { nameAr: 'الصدر', descriptionAr: 'رعاية الجهاز التنفسي' },
  'General Surgery': { nameAr: 'الجراحة العامة', descriptionAr: 'الجراحة العامة' },
  'Nutrition': { nameAr: 'التغذية', descriptionAr: 'التغذية والحمية' },
  'Physiotherapy': { nameAr: 'العلاج الطبيعي', descriptionAr: 'إعادة التأهيل والعلاج الطبيعي' },
};

export interface BackfillReport { scanned: number; filled: number; skippedCustom: number; unmatched: string[] }

const db = () => mongoose.connection.db!;
const specialties = () => db().collection('specialties');

/** Fills nameAr/descriptionAr for the standard names that have none yet. */
export async function backfill(): Promise<BackfillReport> {
  const report: BackfillReport = { scanned: 0, filled: 0, skippedCustom: 0, unmatched: [] };
  const cursor = specialties().find({});
  for await (const doc of cursor) {
    report.scanned += 1;
    const name = typeof doc.name === 'string' ? doc.name.trim() : '';
    const hasArabic = typeof doc.nameAr === 'string' && doc.nameAr.trim().length > 0;
    if (hasArabic) { report.skippedCustom += 1; continue; }
    const entry = ARABIC_NAMES[name];
    if (!entry) { report.unmatched.push(name || String(doc._id)); continue; }
    const update: Record<string, string> = { nameAr: entry.nameAr };
    const hasArabicDescription = typeof doc.descriptionAr === 'string' && doc.descriptionAr.trim().length > 0;
    if (entry.descriptionAr && !hasArabicDescription) update.descriptionAr = entry.descriptionAr;
    await specialties().updateOne({ _id: doc._id }, { $set: update });
    report.filled += 1;
  }
  return report;
}

export interface ValidateReport { ok: boolean; total: number; withoutArabic: string[] }

/** Reports specialties an Arabic reader would still see in English. */
export async function validate(): Promise<ValidateReport> {
  const rows = await specialties().find({}, { projection: { name: 1, nameAr: 1 } }).toArray();
  const withoutArabic = rows
    .filter((row) => !(typeof row.nameAr === 'string' && row.nameAr.trim().length > 0))
    .map((row) => String(row.name ?? row._id));
  return { ok: withoutArabic.length === 0, total: rows.length, withoutArabic };
}

export const migrationId = MIGRATION_ID;
