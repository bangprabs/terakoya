import { DAY_NAMES_ID, formatIdr, formatIndonesianDate } from "@terakoya/shared";
import type {
  AttendanceStatus,
  EducationLevel,
  EnrollmentStatus,
  InvoiceStatus,
  LedgerEntryType,
  PaymentMethod,
  PayoutStatus,
  ProgramType,
  ScheduleRuleItem,
  SessionStatus,
  UserRole,
  VerificationDocType,
  VerificationStatus,
} from "./types";

export { DAY_NAMES_ID, formatIdr, formatIndonesianDate };

export const EDUCATION_LEVEL_LABELS: Record<EducationLevel, string> = {
  PAUD_TK: "PAUD / TK",
  SD: "SD",
  SMP: "SMP",
  SMA: "SMA",
  UMUM: "Umum",
};

export const PROGRAM_TYPE_LABELS: Record<ProgramType, string> = {
  GROUP: "Kelas Grup",
  PRIVATE: "Privat 1-on-1",
};

export const VERIFICATION_STATUS_LABELS: Record<VerificationStatus, string> = {
  UNVERIFIED: "Belum Terverifikasi",
  PENDING_VERIFICATION: "Menunggu Verifikasi",
  VERIFIED: "Terverifikasi",
  REJECTED: "Perlu Revisi",
};

export const ENROLLMENT_STATUS_LABELS: Record<EnrollmentStatus, string> = {
  PENDING_PAYMENT: "Menunggu Pembayaran",
  ACTIVE: "Aktif",
  COMPLETED: "Selesai",
  CANCELLED: "Dibatalkan",
  EXPIRED: "Kedaluwarsa",
};

export const INVOICE_STATUS_LABELS: Record<InvoiceStatus, string> = {
  UNPAID: "Belum Dibayar",
  AWAITING_VERIFICATION: "Menunggu Verifikasi",
  PAID: "Lunas",
  EXPIRED: "Kedaluwarsa",
  CANCELLED: "Dibatalkan",
  REFUNDED: "Dikembalikan",
};

export const SESSION_STATUS_LABELS: Record<SessionStatus, string> = {
  SCHEDULED: "Terjadwal",
  COMPLETED: "Selesai",
  CANCELLED: "Dibatalkan",
  RESCHEDULED: "Dijadwal Ulang",
};

export const PAYOUT_STATUS_LABELS: Record<PayoutStatus, string> = {
  PENDING: "Diproses",
  COMPLETED: "Selesai",
  REJECTED: "Ditolak",
};

export const VERIFICATION_DOC_TYPE_LABELS: Record<VerificationDocType, string> = {
  IJAZAH: "Ijazah",
  SERTIFIKAT: "Sertifikat Pengajar",
  KTP: "KTP / Identitas",
  OTHER: "Dokumen Pendukung",
};

export const LEDGER_ENTRY_TYPE_LABELS: Record<LedgerEntryType, string> = {
  NET_PROVIDER_CREDIT: "Pendapatan Bersih Online",
  PLATFORM_FEE: "Komisi Platform",
  REFUND_DEBIT_PROVIDER: "Pembalikan Refund",
  REFUND_REVERSAL_FEE: "Pengembalian Komisi",
  PAYOUT_DEBIT: "Penarikan Dana",
  PAYOUT_REVERSAL: "Pengembalian Penarikan",
};

export function getLedgerEntryTypeLabel(type: LedgerEntryType | string): string {
  return LEDGER_ENTRY_TYPE_LABELS[type as LedgerEntryType] ?? type;
}

export const ATTENDANCE_STATUS_LABELS: Record<AttendanceStatus, string> = {
  PRESENT: "Hadir",
  LATE: "Terlambat",
  EXCUSED: "Izin",
  ABSENT: "Alpha",
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  VA_BCA: "Virtual Account BCA",
  VA_BRI: "Virtual Account BRI",
  VA_BNI: "Virtual Account BNI",
  VA_MANDIRI: "Virtual Account Mandiri",
  QRIS: "QRIS",
  EWALLET_GOPAY: "GoPay",
  EWALLET_DANA: "DANA",
  EWALLET_OVO: "OVO",
  EWALLET_SHOPEEPAY: "ShopeePay",
  MANUAL_TRANSFER: "Transfer Bank Manual",
  CASH_ON_SITE: "Bayar Tunai di Tempat",
};

export function getPaymentMethodLabel(
  method: PaymentMethod | string | null | undefined
): string {
  if (!method) return "Belum dipilih";
  return PAYMENT_METHOD_LABELS[method as PaymentMethod] ?? method;
}

export const ROLE_LABELS: Record<UserRole, string> = {
  PARENT: "Orang Tua / Wali",
  PROVIDER_OWNER: "Pemilik Tempat Les",
  TUTOR: "Tutor",
  PLATFORM_ADMIN: "Admin Platform",
};

export function formatMinutesWib(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(1440, Math.floor(totalMinutes)));
  const hours = Math.floor(clamped / 60);
  const minutes = clamped % 60;
  return `${String(hours).padStart(2, "0")}.${String(minutes).padStart(2, "0")}`;
}

export function formatScheduleRuleLabel(rule: ScheduleRuleItem): string {
  const day = DAY_NAMES_ID[rule.dayOfWeek] ?? "Hari tidak valid";
  return `${day}, ${formatMinutesWib(rule.startMinute)} - ${formatMinutesWib(rule.endMinute)} WIB`;
}

export function formatShortDateWib(iso: string | Date): string {
  const date = iso instanceof Date ? iso : new Date(iso);
  return new Intl.DateTimeFormat("id-ID", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "Asia/Jakarta",
  }).format(date);
}

export function formatTimeWib(iso: string | Date): string {
  const date = iso instanceof Date ? iso : new Date(iso);
  return new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Jakarta",
  }).format(date);
}

export function formatSessionTimeRangeWib(
  startIso: string,
  endIso: string
): string {
  return `${formatTimeWib(startIso)} - ${formatTimeWib(endIso)} WIB`;
}

export function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter((part) => part.length > 0 && !part.endsWith("."));
  if (parts.length === 0) return "TK";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function isSafeRelativePath(target: string | null | undefined): target is string {
  if (!target) return false;
  return target.startsWith("/") && !target.startsWith("//") && !target.includes("\\");
}

export function getSafeExternalUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function getJakartaTodayKey(offsetDays = 0): string {
  const now = new Date(Date.now() + offsetDays * 24 * 60 * 60 * 1000);
  const shifted = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  return shifted.toISOString().slice(0, 10);
}

export function formatDateTimeWib(iso: string | Date): string {
  return `${formatIndonesianDate(iso)}, ${formatTimeWib(iso)} WIB`;
}

export function formatDecimalId(value: number, maxFractionDigits = 2): string {
  return new Intl.NumberFormat("id-ID", {
    maximumFractionDigits: maxFractionDigits,
  }).format(value);
}

export function formatCountdownLabel(
  expiresAtIso: string,
  nowMs = Date.now()
): { label: string; expired: boolean } {
  const diffMs = new Date(expiresAtIso).getTime() - nowMs;
  if (!Number.isFinite(diffMs) || diffMs <= 0) {
    return { label: "Waktu habis", expired: true };
  }
  const totalMinutes = Math.floor(diffMs / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;
  const seconds = Math.floor((diffMs % 60000) / 1000);

  if (days > 0) {
    return { label: `${days} hari ${hours} jam`, expired: false };
  }
  if (hours > 0) {
    return { label: `${hours} jam ${minutes} menit`, expired: false };
  }
  if (minutes > 0) {
    return { label: `${minutes} menit ${String(seconds).padStart(2, "0")} detik`, expired: false };
  }
  return { label: `${seconds} detik`, expired: false };
}

export function getJakartaMonthKey(iso: string | Date): string {
  const date = iso instanceof Date ? iso : new Date(iso);
  const shifted = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  return shifted.toISOString().slice(0, 7);
}

export function formatMinutesToTimeInput(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(1440, Math.floor(totalMinutes)));
  const hours = Math.floor(clamped / 60);
  const minutes = clamped % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

export function parseTimeInputToMinutes(value: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return hours * 60 + minutes;
}

export function isoToWibDatetimeLocal(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const shifted = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  return shifted.toISOString().slice(0, 16);
}

export function wibDatetimeLocalToIso(value: string): string | null {
  const trimmed = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)) return null;
  const iso = `${trimmed}:00+07:00`;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatMonthLabelId(monthKey: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) return monthKey;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const date = new Date(Date.UTC(year, month - 1, 15, 5, 0, 0));
  return new Intl.DateTimeFormat("id-ID", {
    month: "long",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  }).format(date);
}
