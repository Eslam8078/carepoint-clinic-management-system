# Data model overview

```mermaid
erDiagram
    USER ||--o| DOCTOR : has
    SPECIALTY }o--o{ DOCTOR : assigned
    DOCTOR ||--o{ DOCTOR_SCHEDULE : follows
    DOCTOR ||--o{ TIME_SLOT : offers
    USER ||--o{ APPOINTMENT : books
    DOCTOR ||--o{ APPOINTMENT : receives
    TIME_SLOT ||--o| APPOINTMENT : reserved_for
    USER ||--o{ NOTIFICATION : receives
```

The implementation includes User, Doctor, Specialty, DoctorSchedule, TimeSlot, Appointment, and Notification models. Notifications are user-scoped, carry a type/title/message/read timestamp and may reference an appointment. Full clinical records and audit logs are still future modules.
