import { z } from "zod";

export const USER_ROLES = [
  "PARENT",
  "PROVIDER_OWNER",
  "TUTOR",
  "PLATFORM_ADMIN",
] as const;
export type UserRole = (typeof USER_ROLES)[number];
export const userRoleSchema = z.enum(USER_ROLES);

export const EDUCATION_LEVELS = [
  "PAUD_TK",
  "SD",
  "SMP",
  "SMA",
  "UMUM",
] as const;
export type EducationLevel = (typeof EDUCATION_LEVELS)[number];
export const educationLevelSchema = z.enum(EDUCATION_LEVELS);

export const PROGRAM_TYPES = ["GROUP", "PRIVATE"] as const;
export type ProgramType = (typeof PROGRAM_TYPES)[number];
export const programTypeSchema = z.enum(PROGRAM_TYPES);

export const VERIFICATION_STATUSES = [
  "UNVERIFIED",
  "PENDING_VERIFICATION",
  "VERIFIED",
  "REJECTED",
] as const;
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];
export const verificationStatusSchema = z.enum(VERIFICATION_STATUSES);

export const ENROLLMENT_STATUSES = [
  "PENDING_PAYMENT",
  "ACTIVE",
  "COMPLETED",
  "CANCELLED",
  "EXPIRED",
] as const;
export type EnrollmentStatus = (typeof ENROLLMENT_STATUSES)[number];
export const enrollmentStatusSchema = z.enum(ENROLLMENT_STATUSES);

export const INVOICE_STATUSES = [
  "UNPAID",
  "AWAITING_VERIFICATION",
  "PAID",
  "EXPIRED",
  "CANCELLED",
  "REFUNDED",
] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];
export const invoiceStatusSchema = z.enum(INVOICE_STATUSES);

export const ONLINE_PAYMENT_METHODS = [
  "VA_BCA",
  "VA_BRI",
  "VA_BNI",
  "VA_MANDIRI",
  "QRIS",
  "EWALLET_GOPAY",
  "EWALLET_DANA",
  "EWALLET_OVO",
  "EWALLET_SHOPEEPAY",
] as const;

export const OFFLINE_PAYMENT_METHODS = [
  "MANUAL_TRANSFER",
  "CASH_ON_SITE",
] as const;

export const PAYMENT_METHODS = [
  ...ONLINE_PAYMENT_METHODS,
  ...OFFLINE_PAYMENT_METHODS,
] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export const paymentMethodSchema = z.enum(PAYMENT_METHODS);

export const SESSION_STATUSES = [
  "SCHEDULED",
  "COMPLETED",
  "CANCELLED",
  "RESCHEDULED",
] as const;
export type SessionStatus = (typeof SESSION_STATUSES)[number];
export const sessionStatusSchema = z.enum(SESSION_STATUSES);

export const ATTENDANCE_STATUSES = [
  "PRESENT",
  "LATE",
  "EXCUSED",
  "ABSENT",
] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];
export const attendanceStatusSchema = z.enum(ATTENDANCE_STATUSES);

export const LEDGER_ENTRY_TYPES = [
  "NET_PROVIDER_CREDIT",
  "PLATFORM_FEE",
  "REFUND_DEBIT_PROVIDER",
  "REFUND_REVERSAL_FEE",
  "PAYOUT_DEBIT",
  "PAYOUT_REVERSAL",
] as const;
export type LedgerEntryType = (typeof LEDGER_ENTRY_TYPES)[number];
export const ledgerEntryTypeSchema = z.enum(LEDGER_ENTRY_TYPES);

export const PAYOUT_STATUSES = ["PENDING", "COMPLETED", "REJECTED"] as const;
export type PayoutStatus = (typeof PAYOUT_STATUSES)[number];
export const payoutStatusSchema = z.enum(PAYOUT_STATUSES);

export const VERIFICATION_DOC_TYPES = [
  "IJAZAH",
  "SERTIFIKAT",
  "KTP",
  "OTHER",
] as const;
export type VerificationDocType = (typeof VERIFICATION_DOC_TYPES)[number];
export const verificationDocTypeSchema = z.enum(VERIFICATION_DOC_TYPES);

export const SLOT_RESERVATION_STATUSES = [
  "HELD",
  "CONVERTED",
  "RELEASED",
] as const;
export type SlotReservationStatus = (typeof SLOT_RESERVATION_STATUSES)[number];
export const slotReservationStatusSchema = z.enum(SLOT_RESERVATION_STATUSES);

export const NOTIFICATION_TYPES = [
  "GENERAL",
  "INVOICE_CREATED",
  "PAYMENT_CONFIRMED",
  "PAYMENT_REJECTED",
  "BOOKING_ACTIVE",
  "SESSION_REPORT",
  "SESSION_CANCELLED",
  "SESSION_RESCHEDULED",
  "VERIFICATION_DECISION",
  "PAYOUT_DECISION",
  "REFUND_PROCESSED",
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];
export const notificationTypeSchema = z.enum(NOTIFICATION_TYPES);
