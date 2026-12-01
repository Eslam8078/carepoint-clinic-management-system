# Carepoint User Manual

This manual describes the intended role workflows visible in the current application. Exact menu names may vary by build.

## Patient
1. Register with your own email and a strong password.
2. Sign in and review your profile.
3. Browse doctors/specialties and inspect available appointment slots.
4. Select a future slot and submit a booking.
5. Review upcoming and past appointments; cancel or reschedule only when the appointment is eligible.
6. Open the clinical workspace to view records, prescriptions and laboratory information associated with your account.
7. Review invoices and payment status. If Paymob is configured, begin checkout from an eligible invoice. A browser redirect alone does not confirm payment.
8. Review notifications and sign out when finished.

## Doctor
1. Sign in using the doctor account created by an administrator.
2. Maintain permitted professional profile information.
3. Configure weekly availability and generate future slots.
4. Review appointments assigned to your doctor profile.
5. Use allowed status transitions during the visit.
6. For a completed visit, create the medical record, prescription and laboratory request as appropriate.
7. Review patient information only for appointments/records you are authorized to access.

## Administrator
1. Sign in using a provisioned admin account.
2. Review the overview and reports.
3. Manage doctor accounts and specialties.
4. Manage patient account status and appointments.
5. Manage schedules and slot generation.
6. Review clinical administration pages and audit history where available.
7. Moderate reviews if the moderation workflow is enabled in the deployed build.

## Safety notes
- Use synthetic demo accounts and synthetic clinical data only.
- Do not share accounts or access another person's records.
- Do not enter real patient data into an unreviewed educational deployment.
- If a payment is pending, wait for provider confirmation; do not rely on the redirect page.


## Account and profile settings

All signed-in roles can update their own full name, phone number and preferred language from the profile panel. Email is read-only because an email verification workflow is not implemented. Password changes require the current password; after a successful change the system invalidates existing access tokens and signs the current browser out.

Doctors can also update their biography and appointment duration and manage their own weekly working-hour blocks from the doctor portal. Specialty assignments and account activation remain administrator-controlled. The administrator generates future bookable slots after schedule blocks have been configured.
