/**
 * Every email a patient receives carries the Arabic text first and the English text after it.
 * The clinic serves Arabic-speaking patients, and a patient who reads only one of the two
 * languages should never have to guess what the message says. The password-reset email is
 * deliberately left as it is; this file covers the messages the clinic sends about visits.
 */

/** Arabic block, a blank line, then the English block. */
function bilingual(arabic: string[], english: string[]) {
  return [...arabic, '', ...english].join('\n');
}

export interface ReminderMailInput {
  patientName: string;
  doctorName: string;
  clinicName: string;
  /** The visit time already formatted in the clinic's timezone. */
  when: string;
  lead: 'tomorrow' | 'in about an hour';
}

export function reminderMail(input: ReminderMailInput) {
  const arLead = input.lead === 'tomorrow' ? 'غدًا' : 'بعد ساعة تقريبًا';
  const subject = input.lead === 'tomorrow'
    ? 'تذكير بموعدك غدًا · Reminder: your visit tomorrow'
    : 'تذكير بموعدك بعد ساعة · Reminder: your visit in about an hour';
  const text = bilingual(
    [
      `مرحبًا ${input.patientName}،`,
      '',
      `نذكّرك بموعدك مع ${input.doctorName} في ${input.clinicName}.`,
      `الموعد: ${input.when} (بتوقيت العيادة)، ${arLead}.`,
      '',
      'إذا لم تستطع الحضور، يرجى إلغاء الموعد أو تغييره من حسابك في CarePoint ليتيح لغيرك استخدام الموعد.',
    ],
    [
      `Hello ${input.patientName},`,
      '',
      `This is a reminder of your appointment with ${input.doctorName} at ${input.clinicName}.`,
      `When: ${input.when} (clinic time), ${input.lead}.`,
      '',
      'If you cannot come, please cancel or reschedule from your Carepoint account so someone else can use the slot.',
    ],
  );
  return { subject, text };
}

export interface WaitlistMailInput {
  patientName: string;
  doctorName: string;
  clinicName: string;
  /** The calendar day in the clinic's timezone, as YYYY-MM-DD. */
  date: string;
  /** The freed time, already formatted in the clinic's timezone. */
  time: string;
  link: string;
}

export function waitlistMail(input: WaitlistMailInput) {
  const subject = `موعد متاح يوم ${input.date} في ${input.clinicName} · A time opened up on ${input.date}`;
  const text = bilingual(
    [
      `مرحبًا ${input.patientName}،`,
      '',
      `تم إلغاء موعد مع ${input.doctorName} يوم ${input.date}، فأصبح موعد الساعة ${input.time} متاحًا مرة أخرى.`,
      `احجز من هنا: ${input.link}`,
      '',
      'إذا لم تعد تحتاج هذا اليوم، يمكنك إزالة اسمك من قائمة الانتظار من حسابك.',
    ],
    [
      `Hello ${input.patientName},`,
      '',
      `A visit with ${input.doctorName} on ${input.date} was cancelled, so the ${input.time} time is free again.`,
      `Book it here: ${input.link}`,
      '',
      'If you no longer need this day, you can remove your place from the waitlist in your portal.',
    ],
  );
  return { subject, text };
}
