import { getLang } from './i18n';

/**
 * The API answers in English. This layer turns the messages a person actually sees into Arabic
 * at the edge of the client, so the server keeps one language in its logs and error payloads.
 * A message with no rule stays English rather than becoming a worse sentence.
 */
type Rule = { re: RegExp; ar: string | ((m: RegExpMatchArray) => string) };

const RULES: Rule[] = [
  { re: /^An account with this email already exists$/, ar: 'يوجد حساب مسجل بهذا البريد بالفعل.' },
  { re: /^A clinic must keep at least one active administrator$/, ar: 'لازم يفضل مسؤول واحد نشط على الأقل في العيادة.' },
  { re: /^You cannot suspend your own administrator membership$/, ar: 'مش تقدر توقف حسابك أنت.' },
  { re: /^New password must be at least 12 characters$/, ar: 'كلمة المرور الجديدة لازم تكون 12 حرف على الأقل.' },
  { re: /^Current password is incorrect$/, ar: 'كلمة المرور الحالية غير صحيحة.' },
  { re: /^New password must be different from the current password$/, ar: 'كلمة المرور الجديدة لازم تختلف عن الحالية.' },
  // Guards that refuse a delete or a status change
  { re: /^This doctor still has (\d+) upcoming appointment\(s\)\. Cancel or move them before removing the doctor\.$/,
    ar: (m) => `هذا الطبيب لديه ${m[1]} موعد قادم. ألغِ المواعيد أو انقلها قبل حذف الطبيب.` },
  { re: /^This specialty is still used by (\d+) active doctor\(s\) and (\d+) pre-visit question\(s\)\. Move them to another specialty first\.$/,
    ar: (m) => `هذا التخصص ما زال مستخدماً عند ${m[1]} طبيب نشط و${m[2]} سؤال ما قبل زيارة. انقلهم إلى تخصص آخر أولاً.` },
  { re: /^This record still has (\d+) prescription\(s\), (\d+) lab order\(s\) and (\d+) invoice\(s\)\. Delete those first\.$/,
    ar: (m) => `هذا السجل ما زالت له ${m[1]} وصفة و${m[2]} طلب تحليل و${m[3]} فاتورة. احذفها أولاً.` },
  { re: /^Only cancelled or no-show appointments can be deleted\. A completed visit stays in the patient record\.$/,
    ar: 'لا يمكن حذف إلا المواعيد الملغاة أو الغائبة. الزيارة المكتملة تبقى في سجل المريض.' },
  { re: /^This lab order is already in progress or completed, so it stays in the record\.$/,
    ar: 'طلب التحليل بدأ أو اكتمل، لذلك يبقى في السجل.' },
  { re: /^This invoice already has a payment recorded, so it cannot be deleted\. Void it instead\.$/,
    ar: 'هذه الفاتورة مسجّل عليها دفع، فلا يمكن حذفها. ألغِها بدلاً من ذلك.' },
  { re: /^This appointment cannot be reverted any further$/,
    ar: 'لا يمكن التراجع عن هذا الموعد أكثر من ذلك.' },
  { re: /^The original time slot has already been taken by someone else$/,
    ar: 'الموعد الأصلي أخذه شخص آخر بالفعل.' },
  { re: /^original time slot already taken$/,
    ar: 'الموعد الأصلي أخذه شخص آخر بالفعل.' },
  { re: /^A past cancelled visit cannot be reopened$/,
    ar: 'لا يمكن إعادة فتح زيارة ملغاة في الماضي.' },
  { re: /^A patient can only be checked in on the day of the appointment$/,
    ar: 'لا يمكن تسجيل حضور المريض إلا في يوم الموعد.' },
  { re: /^A no-show can only be recorded after the scheduled appointment end time$/,
    ar: 'لا يمكن تسجيل الغياب إلا بعد انتهاء وقت الموعد.' },
  { re: /^Appointment status changed\. Refresh and try again\.$/,
    ar: 'تغيّرت حالة الموعد. حدّث الصفحة وحاول مرة أخرى.' },
  { re: /^Cannot change appointment from (\w+) to (\w+)$/,
    ar: 'لا يمكن تغيير حالة الموعد بهذا الشكل.' },
  { re: /^This schedule overlaps an existing active schedule$/,
    ar: 'هذا الجدول يتعارض مع جدول نشط موجود.' },
  { re: /^You can only delete records you wrote$/, ar: 'لا يمكنك حذف إلا السجلات التي كتبتها.' },
  { re: /^You can only delete prescriptions you wrote$/, ar: 'لا يمكنك حذف إلا الوصفات التي كتبتها.' },
  { re: /^You can only delete lab orders you requested$/, ar: 'لا يمكنك حذف إلا طلبات التحليل التي طلبتها.' },
  { re: /^You can only edit your own schedule$/, ar: 'لا يمكنك تعديل إلا جدولك.' },
  { re: /^You can only delete your own schedule$/, ar: 'لا يمكنك حذف إلا جدولك.' },
  { re: /^You can only view your own schedule$/, ar: 'يمكنك عرض جدولك فقط.' },
  { re: /^You cannot suspend your own administrator membership$/, ar: 'لا يمكنك إيقاف عضويتك كمسؤول.' },
  { re: /^This account is already closed$/, ar: 'هذا الحساب مغلق بالفعل.' },
  { re: /^This reset link is invalid or has expired$/, ar: 'رابط الاستعادة غير صالح أو انتهت مدته.' },

  // Access and session
  { re: /^Authentication required$/, ar: 'لازم تسجيل الدخول أولاً.' },
  { re: /^You do not have access to this clinic$/, ar: 'ليس لديك صلاحية على هذه العيادة.' },
  { re: /^You do not have permission to perform this action$/, ar: 'ليس لديك صلاحية لهذا الإجراء.' },
  { re: /^Clinic context is required$/, ar: 'لازم اختيار العيادة أولاً.' },
  { re: /^Invalid clinic identifier$/, ar: 'معرّف العيادة غير صحيح.' },
  { re: /^Account is unavailable$/, ar: 'الحساب غير متاح.' },
  { re: /^Account not found$/, ar: 'الحساب غير موجود.' },
  { re: /^Invalid email or password$/, ar: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.' },
  { re: /^An account with this email already exists$/, ar: 'يوجد حساب بهذا البريد الإلكتروني بالفعل.' },
  { re: /^Too many attempts\. Try again later\.$/, ar: 'محاولات كثيرة. حاول بعد قليل.' },

  // Validation
  { re: /^Validation failed$/, ar: 'البيانات غير مكتملة أو غير صحيحة.' },
  { re: /^One or more specialties are invalid or inactive$/, ar: 'تخصص واحد أو أكثر غير صالح أو غير نشط.' },
  { re: /^Online payments are not configured$/, ar: 'الدفع الأونلاين غير مُفعّل.' },
  { re: /^Appointment slot state is inconsistent; cancellation was not completed$/, ar: 'حالة الموعد غير متسقة، ولم يكتمل الإلغاء.' },
  { re: /^Your profile phone number must include a valid international country code$/, ar: 'رقم الهاتف لازم يكون بصيغة دولية صحيحة.' },
  { re: /^endTime must be later than startTime$/, ar: 'وقت النهاية لازم يكون بعد وقت البداية.' },
  { re: /^Slot is unavailable$/, ar: 'الموعد غير متاح.' },

  // Generic shapes the API repeats for every entity
  { re: /^Invalid (.+) identifier$/, ar: 'المعرّف غير صحيح.' },
  { re: /^(.+) not found$/, ar: 'العنصر المطلوب غير موجود.' },
  { re: /^(.+) not found in this clinic$/, ar: 'العنصر المطلوب غير موجود في هذه العيادة.' },
  { re: /^(.+) must be at least (\d+) characters$/, ar: (m) => `${m[1]} لازم يكون ${m[2]} حرفاً على الأقل.` },
  { re: /^(.+) must be a valid email$/, ar: 'البريد الإلكتروني غير صحيح.' },
  { re: /^String must contain at least (\d+) character\(s\)$/, ar: (m) => `لازم ${m[1]} حرف على الأقل.` },
];

/** Translates a server message for the Arabic interface. English stays as-is. */
export function trServer(message: string): string {
  if (getLang() !== 'ar' || !message) return message;
  for (const rule of RULES) {
    const match = message.match(rule.re);
    if (match) return typeof rule.ar === 'string' ? rule.ar : rule.ar(match);
  }
  return message;
}
