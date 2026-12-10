export type User = { id: string; fullName: string; email: string; role: string; phone?: string; preferredLanguage?: 'ar' | 'en'; isPlatformAdmin?: boolean };

export type Dashboard = {
  patients: number;
  doctors: number;
  totalAppointments: number;
  upcomingAppointments: number;
  statusCounts: { _id: string; count: number }[];
};

export type NotificationItem = {
  _id: string;
  title: string;
  message: string;
  type: string;
  createdAt: string;
  readAt?: string;
};

export type AppointmentRow = {
  _id: string;
  patientId?: { fullName?: string; email?: string };
  doctorId?: { userId?: { fullName?: string } };
  startAt: string;
  status: string;
  reason?: string;
};

export type PortalAppointment = {
  _id: string;
  startAt: string;
  endAt: string;
  status: string;
  reason?: string;
  intakeAnswers?: { questionId: string; question: string; answers: string[] }[];
  intakeSummary?: string;
  redFlags?: { question: string; answer: string }[];
  doctorId?: any;
  patientId?: any;
  timeSlotId?: string;
};

export type PublicDoctor = {
  _id: string;
  userId?: { fullName?: string };
  specialtyIds?: { name?: string; nameAr?: string }[];
  consultationFee?: number;
  bio?: string;
  rating?: { averageRating: number; reviewCount: number };
};

export type AvailableSlot = { _id: string; startAt: string; endAt: string };

export type WaitlistItem = {
  _id: string;
  date: string;
  status: string;
  createdAt: string;
  noticeCount?: number;
  doctorId?: { _id: string; userId?: { fullName?: string } };
};

export type SpecialtyRow = { _id: string; name: string; nameAr?: string; isActive?: boolean; description?: string; descriptionAr?: string };

export type ScheduleRow = {
  _id: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  slotDurationMinutes: number;
  isActive: boolean;
};

export type AdminDoctorRow = { _id: string; userId?: { fullName?: string; isActive?: boolean } };

export type UiPreferences = {
  theme: 'light' | 'dark';
  density: 'comfortable' | 'compact';
  reduceMotion: boolean;
  accent: 'teal' | 'blue' | 'violet';
};
