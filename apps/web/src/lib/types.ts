import type {
  AttendanceStatus,
  EducationLevel,
  EnrollmentStatus,
  InvoiceStatus,
  LedgerEntryType,
  NotificationType,
  PaginationMeta,
  PaymentMethod,
  PayoutStatus,
  ProgramType,
  SessionStatus,
  UserRole,
  VerificationDocType,
  VerificationStatus,
} from "@terakoya/shared";

export type {
  AttendanceStatus,
  EducationLevel,
  EnrollmentStatus,
  InvoiceStatus,
  LedgerEntryType,
  NotificationType,
  PaginationMeta,
  PaymentMethod,
  PayoutStatus,
  ProgramType,
  SessionStatus,
  UserRole,
  VerificationDocType,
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

export interface ChildItem {
  id: string;
  parentId: string;
  fullName: string;
  birthDate: string | null;
  level: EducationLevel;
  schoolName: string | null;
  notes: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface EnrollmentInvoiceSummary {
  id: string;
  invoiceNumber: string;
  amount: number;
  status: InvoiceStatus;
  paymentMethod?: PaymentMethod | string | null;
  expiresAt: string;
  paidAt?: string | null;
}

export interface EnrollmentSessionRef {
  id: string;
  startAt: string;
  endAt: string;
  status: SessionStatus;
}

export interface EnrollmentItem {
  id: string;
  providerId: string;
  programId: string;
  parentId: string;
  childId: string;
  packageOptionId: string | null;
  trialSessionId: string | null;
  renewedFromId: string | null;
  status: EnrollmentStatus;
  isTrial: boolean;
  totalSessions: number;
  consumedSessions: number;
  price: number;
  startAt: string | null;
  expiresAt: string | null;
  cancelReason: string | null;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
  provider: {
    id: string;
    name: string;
    slug: string;
    city: string;
    district: string;
    verificationStatus: VerificationStatus;
  };
  program: {
    id: string;
    title: string;
    type: ProgramType;
    level: EducationLevel;
    durationMinutes: number;
    sessionsPerPackage: number;
    packagePrice: number;
    maxStudents: number;
    subject: SubjectChip;
    tutor: {
      id: string;
      displayName: string;
    };
  };
  child: {
    id: string;
    fullName: string;
    level: EducationLevel;
  };
  packageOption: PackageOptionItem | null;
  trialSession: EnrollmentSessionRef | null;
  invoice: EnrollmentInvoiceSummary | null;
  slotReservations: Array<{
    id: string;
    startAt: string;
    endAt: string;
    status: string;
    expiresAt: string;
  }>;
  privateSessions: EnrollmentSessionRef[];
}

export interface BookingResult {
  enrollment: {
    id: string;
    status: EnrollmentStatus;
    isTrial: boolean;
    totalSessions: number;
    price: number;
  };
  invoice: {
    id: string;
    invoiceNumber: string;
    amount: number;
    status: InvoiceStatus;
    expiresAt: string;
  } | null;
  sessions?: EnrollmentSessionRef[];
}

export interface ReceiptItem {
  id: string;
  receiptNumber: string;
  amount: number;
  paymentMethod: PaymentMethod | string;
  issuedAt: string;
  notes: string | null;
}

export interface ProviderBankDetails {
  bankName: string | null;
  bankAccountNumber: string | null;
  bankAccountHolder: string | null;
}

export interface PaymentInstructions {
  method?: PaymentMethod | string;
  channel?: "VIRTUAL_ACCOUNT" | "QRIS" | "EWALLET" | string;
  bankName?: string;
  virtualAccountNumber?: string;
  qrisPayload?: string;
  qrSvg?: string;
  qrSvgDataUrl?: string;
  walletProvider?: string;
  checkoutReference?: string;
  checkoutUrl?: string;
  amount?: number;
  expiresAt?: string;
  instructions?: string[];
}

export interface InvoiceListItem {
  id: string;
  invoiceNumber: string;
  enrollmentId: string;
  providerId: string;
  parentId: string;
  amount: number;
  platformFeePercent: number;
  platformFeeAmount: number;
  netProviderAmount: number;
  status: InvoiceStatus;
  paymentMethod: PaymentMethod | string | null;
  gatewayProvider: string | null;
  externalReference: string | null;
  transferProofUrl: string | null;
  rejectionReason: string | null;
  expiresAt: string;
  paidAt: string | null;
  refundedAt: string | null;
  createdAt: string;
  provider: {
    id: string;
    name: string;
    slug: string;
    city: string;
    district: string;
  };
  enrollment: {
    id: string;
    status: EnrollmentStatus;
    isTrial: boolean;
    child: { id: string; fullName: string };
    program: { id: string; title: string; type: ProgramType };
  };
  receipt: {
    id: string;
    receiptNumber: string;
    issuedAt: string;
  } | null;
}

export interface InvoiceDetail {
  id: string;
  invoiceNumber: string;
  enrollmentId: string;
  providerId: string;
  parentId: string;
  amount: number;
  platformFeePercent: number;
  platformFeeAmount: number;
  netProviderAmount: number;
  status: InvoiceStatus;
  paymentMethod: PaymentMethod | string | null;
  gatewayProvider: string | null;
  externalReference: string | null;
  paymentInstructions: PaymentInstructions | null;
  transferProofUrl: string | null;
  rejectionReason: string | null;
  expiresAt: string;
  paidAt: string | null;
  refundedAt: string | null;
  refundReason: string | null;
  refundReference: string | null;
  createdAt: string;
  updatedAt: string;
  provider: {
    id: string;
    name: string;
    slug: string;
    city: string;
    district: string;
    verificationStatus: VerificationStatus;
  };
  enrollment: {
    id: string;
    status: EnrollmentStatus;
    isTrial: boolean;
    totalSessions: number;
    consumedSessions: number;
    startAt: string | null;
    expiresAt: string | null;
    child: {
      id: string;
      fullName: string;
      level: EducationLevel;
    };
    program: {
      id: string;
      title: string;
      type: ProgramType;
      level: EducationLevel;
      durationMinutes: number;
      subject: SubjectChip;
      tutor: { id: string; displayName: string };
    };
    packageOption: PackageOptionItem | null;
    trialSession: EnrollmentSessionRef | null;
  };
  receipt: ReceiptItem | null;
  providerBankDetails?: ProviderBankDetails;
}

export interface SandboxSimulateResult {
  webhook: {
    received: boolean;
    duplicate: boolean;
    eventId: string;
    status: string;
    invoiceId: string | null;
  };
  invoice: InvoiceDetail;
}

export interface MonitoringProgramRef {
  id: string;
  title: string;
  type: ProgramType;
  level: EducationLevel;
  durationMinutes?: number;
  subject: SubjectChip;
  provider: {
    id: string;
    name: string;
    slug: string;
    city: string;
    district: string;
  };
}

export interface MonitoringUpcomingSession {
  id: string;
  enrollmentId: string | null;
  isTrial: boolean;
  startAt: string;
  endAt: string;
  status: SessionStatus;
  tutor: { id: string; displayName: string };
  program: MonitoringProgramRef;
}

export interface MonitoringEnrollment {
  id: string;
  programId: string;
  status: EnrollmentStatus;
  isTrial: boolean;
  totalSessions: number;
  consumedSessions: number;
  remainingSessions: number;
  startAt: string | null;
  program: MonitoringProgramRef & {
    tutor: { id: string; displayName: string };
  };
}

export interface MonitoringSubjectStat {
  subjectId: string;
  subjectName: string;
  subjectSlug: string;
  totalSessions: number;
  attendanceRate: number;
  avgComprehension: number | null;
}

export interface MonitoringStats {
  attendanceRate: number;
  totalRecordedSessions: number;
  completedSessions: number;
  avgComprehension: number | null;
  bySubject: MonitoringSubjectStat[];
}

export interface MonitoringTimelineItem {
  id: string;
  sessionId: string;
  enrollmentId: string;
  sessionDate: string;
  startAt: string;
  endAt: string;
  sessionStatus: SessionStatus;
  attendance: AttendanceStatus;
  comprehensionScore: number | null;
  homework: string | null;
  parentNote: string | null;
  topicSummary: string | null;
  classNotes: string | null;
  program: MonitoringProgramRef;
  tutor: { id: string; displayName: string };
  createdAt: string;
  updatedAt: string;
}

export interface ChildMonitoringResponse {
  child: ChildItem;
  upcomingSessions: MonitoringUpcomingSession[];
  activeEnrollments: MonitoringEnrollment[];
  stats: MonitoringStats;
  timeline: MonitoringTimelineItem[];
}

export interface ReviewUpsertResponse {
  review: {
    id: string;
    providerId: string;
    parentId: string;
    rating: number;
    comment: string | null;
    createdAt: string;
    updatedAt: string;
  };
  providerRating: {
    avgRating: number;
    reviewCount: number;
  };
}

export interface VerificationDocumentItem {
  id: string;
  docType: VerificationDocType;
  fileUrl: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

export interface ProviderProfile {
  id: string;
  ownerId: string;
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
  bankName: string | null;
  bankAccountNumber: string | null;
  bankAccountHolder: string | null;
  verificationStatus: VerificationStatus;
  verifiedAt: string | null;
  rejectionReason: string | null;
  isPublished: boolean;
  avgRating: number;
  reviewCount: number;
  createdAt: string;
  updatedAt: string;
  verificationDocuments: VerificationDocumentItem[];
}

export interface ProviderPhotoUploadResult {
  url: string;
  photos: string[];
}

export interface VerificationDocUploadResult {
  document: VerificationDocumentItem;
  verificationStatus: VerificationStatus;
}

export interface ProviderTutorItem {
  id: string;
  providerId: string;
  userId: string;
  displayName: string;
  bio: string | null;
  education: string | null;
  specialties: string | null;
  isOwnerTutor: boolean;
  canManageAvailability: boolean;
  isActive: boolean;
  email: string;
  fullName: string;
  phone: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProviderPackageOptionItem {
  id: string;
  label: string;
  sessionCount: number;
  price: number;
  isActive: boolean;
}

export interface ProviderProgramItem {
  id: string;
  providerId: string;
  tutorId: string;
  subjectId: string;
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
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  subject: SubjectChip;
  tutor: {
    id: string;
    displayName: string;
    isOwnerTutor: boolean;
    isActive: boolean;
  };
  scheduleRules: ScheduleRuleItem[];
  packageOptions: ProviderPackageOptionItem[];
}

export interface TutorAvailabilitySlot {
  id: string;
  tutorId: string;
  dayOfWeek: number;
  startMinute: number;
  endMinute: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TutorBlackoutDate {
  id: string;
  tutorId: string;
  date: string;
  reason: string | null;
  createdAt: string;
}

export interface ProviderLedgerEntry {
  id: string;
  providerId: string;
  invoiceId: string | null;
  payoutRequestId: string | null;
  type: LedgerEntryType | string;
  amount: number;
  description: string;
  createdAt: string;
  invoice: {
    id: string;
    invoiceNumber: string;
  } | null;
  payoutRequest: {
    id: string;
    status: PayoutStatus;
    transferReference: string | null;
  } | null;
}

export interface ProviderPayoutRequest {
  id: string;
  providerId: string;
  amount: number;
  bankName: string;
  bankAccountNumber: string;
  bankAccountHolder: string;
  status: PayoutStatus;
  transferReference: string | null;
  rejectionReason: string | null;
  processedById: string | null;
  processedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProviderFinanceSummary {
  verificationStatus: VerificationStatus;
  canRequestPayout: boolean;
  bankAccount: ProviderBankDetails;
  availableBalance: number;
  pendingPayout: number;
  totalOnlineRevenue: number;
  totalOfflineRevenue: number;
  totalPlatformFees: number;
  totalWithdrawn: number;
  ledgerEntries: ProviderLedgerEntry[];
  payoutRequests: ProviderPayoutRequest[];
}

export interface TutorSessionReportDetail {
  id: string;
  attendance: AttendanceStatus;
  comprehensionScore: number | null;
  homework: string | null;
  parentNote: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TutorSessionRosterItem {
  childId: string;
  childName: string;
  childLevel: EducationLevel;
  enrollmentId: string;
  enrollmentStatus: EnrollmentStatus;
  isTrial: boolean;
  totalSessions: number;
  consumedSessions: number;
  parentId: string;
  parentName: string;
  parentPhone: string | null;
  report: TutorSessionReportDetail | null;
}

export interface TutorSessionItem {
  id: string;
  programId: string;
  tutorId: string;
  enrollmentId: string | null;
  startAt: string;
  endAt: string;
  status: SessionStatus;
  topicSummary: string | null;
  classNotes: string | null;
  cancelReason: string | null;
  rescheduleReason: string | null;
  completedAt: string | null;
  program: {
    id: string;
    title: string;
    type: ProgramType;
    level: EducationLevel;
    durationMinutes: number;
    maxStudents: number;
    subject: SubjectChip;
    provider: {
      id: string;
      name: string;
      slug: string;
    };
  };
  tutor: {
    id: string;
    displayName: string;
  };
  attendanceReports: Array<{
    id: string;
    sessionId: string;
    enrollmentId: string;
    childId: string;
    attendance: AttendanceStatus;
    comprehensionScore: number | null;
    homework: string | null;
    parentNote: string | null;
    createdAt: string;
    updatedAt: string;
  }>;
  roster: TutorSessionRosterItem[];
}

export interface SubmitSessionReportPayload {
  topicSummary: string;
  classNotes: string | null;
  reports: Array<{
    childId: string;
    enrollmentId: string;
    attendance: AttendanceStatus;
    comprehensionScore: number | null;
    homework: string | null;
    parentNote: string | null;
  }>;
}

export interface RescheduleWarning {
  childId: string;
  childName: string;
  reason: string;
}

export interface RescheduleSessionResult {
  session: {
    id: string;
    startAt: string;
    endAt: string;
    status: SessionStatus;
    rescheduleReason: string | null;
  };
  warnings: RescheduleWarning[];
}

export interface CancelSessionResult {
  session: {
    id: string;
    status: SessionStatus;
    cancelReason: string | null;
  };
  makeupRequired: boolean;
  notifiedParentCount: number;
}

export interface AdminVerificationItem {
  id: string;
  name: string;
  slug: string;
  city: string;
  district: string;
  educationBackground: string | null;
  verificationStatus: VerificationStatus;
  verifiedAt: string | null;
  verifiedById: string | null;
  rejectionReason: string | null;
  isPublished: boolean;
  createdAt: string;
  updatedAt: string;
  owner: {
    id: string;
    fullName: string;
    email: string;
    phone: string | null;
  };
  verificationDocuments: VerificationDocumentItem[];
}

export interface AdminPayoutItem extends ProviderPayoutRequest {
  provider: {
    id: string;
    name: string;
    slug: string;
    city: string;
    verificationStatus: VerificationStatus;
  };
  processedBy: {
    id: string;
    fullName: string;
    email: string;
  } | null;
}

export interface PlatformSettings {
  id: string;
  platformFeePercent: number;
  invoiceExpiryHours: number;
  manualVerificationHours: number;
  updatedAt?: string;
}

export interface AdminReviewItem {
  id: string;
  providerId: string;
  parentId: string;
  rating: number;
  comment: string | null;
  isHidden: boolean;
  moderationNote: string | null;
  moderatedAt: string | null;
  createdAt: string;
  updatedAt: string;
  provider: {
    id: string;
    name: string;
    slug: string;
  };
  parent: {
    id: string;
    fullName: string;
    email: string;
  };
  moderatedBy: {
    id: string;
    fullName: string;
  } | null;
}
