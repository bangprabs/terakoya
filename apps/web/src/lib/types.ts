import type {
  AttendanceStatus,
  EducationLevel,
  EnrollmentStatus,
  InvoiceStatus,
  NotificationType,
  PaginationMeta,
  PayoutStatus,
  ProgramType,
  SessionStatus,
  UserRole,
  VerificationStatus,
} from "@terakoya/shared";

export type {
  AttendanceStatus,
  EducationLevel,
  EnrollmentStatus,
  InvoiceStatus,
  NotificationType,
  PaginationMeta,
  PayoutStatus,
  ProgramType,
  SessionStatus,
  UserRole,
  VerificationStatus,
};

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  providerId?: string | null;
  tutorId?: string | null;
}

export interface ProviderSummary {
  id: string;
  name: string;
  slug: string;
  city: string;
  district: string;
  verificationStatus: VerificationStatus;
  isPublished: boolean;
  avgRating: number;
  reviewCount: number;
}

export interface TutorSummary {
  id: string;
  providerId: string;
  displayName: string;
  isOwnerTutor: boolean;
  canManageAvailability: boolean;
  isActive: boolean;
}

export interface AuthSessionResponse {
  accessToken: string;
  refreshToken: string;
  user: AuthUser;
}

export interface AuthMeResponse extends AuthUser {
  phone: string | null;
  provider: ProviderSummary | null;
  tutor: TutorSummary | null;
}

export interface StoredTokens {
  accessToken: string;
  refreshToken: string;
}

export interface SubjectItem {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  isActive: boolean;
}

export interface SubjectChip {
  id: string;
  name: string;
  slug: string;
}

export interface DiscoveryProviderItem {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  educationBackground: string | null;
  city: string;
  district: string;
  address: string | null;
  photos: string[];
  verificationStatus: VerificationStatus;
  verifiedAt: string | null;
  avgRating: number;
  reviewCount: number;
  startingPrice: number | null;
  subjects: SubjectChip[];
  levels: EducationLevel[];
  programTypes: ProgramType[];
  programCount: number;
  createdAt: string;
}

export interface ScheduleRuleItem {
  id: string;
  dayOfWeek: number;
  startMinute: number;
  endMinute: number;
}

export interface PackageOptionItem {
  id: string;
  label: string;
  sessionCount: number;
  price: number;
}

export interface PublicTutorItem {
  id: string;
  displayName: string;
  bio: string | null;
  education: string | null;
  specialties: string | null;
  isOwnerTutor: boolean;
}

export interface PublicProgramItem {
  id: string;
  title: string;
  description: string | null;
  syllabus: string | null;
  level: EducationLevel;
  type: ProgramType;
  maxStudents: number;
  durationMinutes: number;
  packagePrice: number;
  sessionsPerPackage: number;
  trialEnabled: boolean;
  trialPrice: number;
  subject: SubjectChip;
  tutor: {
    id: string;
    displayName: string;
  };
  scheduleRules: ScheduleRuleItem[];
  packageOptions: PackageOptionItem[];
}

export interface PublicReviewItem {
  id: string;
  rating: number;
  comment: string | null;
  createdAt: string;
  updatedAt: string;
  parent: {
    fullName: string;
  };
}

export interface PublicProviderShowcase {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  educationBackground: string | null;
  teachingMethod: string | null;
  city: string;
  district: string;
  address: string | null;
  mapsUrl: string | null;
  whatsappNumber: string | null;
  photos: string[];
  verificationStatus: VerificationStatus;
  verifiedAt: string | null;
  isPublished: boolean;
  avgRating: number;
  reviewCount: number;
  createdAt: string;
  tutors: PublicTutorItem[];
  programs: PublicProgramItem[];
  reviews: PublicReviewItem[];
}

export interface UpcomingGroupSession {
  id: string;
  programId: string;
  tutorId: string;
  startAt: string;
  endAt: string;
  status: SessionStatus;
  maxStudents: number;
  remainingSeats: number;
}

export interface PrivateSlot {
  startAt: string;
  endAt: string;
}

export interface NotificationItem {
  id: string;
  userId: string;
  type: NotificationType | string;
  title: string;
  body: string;
  link: string | null;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationsPayload {
  items: NotificationItem[];
  unreadCount: number;
}
