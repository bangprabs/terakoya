import { z } from "zod";
import {
  educationLevelSchema,
  programTypeSchema,
  verificationStatusSchema,
} from "./enums";

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
}

export interface ApiSuccess<T> {
  success: true;
  data: T;
  meta?: PaginationMeta;
}

export interface ApiFailure {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

export const registerSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160),
  password: z.string().min(8).max(100),
  phone: z.string().trim().min(8).max(25).optional(),
  role: z.enum(["PARENT", "PROVIDER_OWNER"]),
  providerName: z.string().trim().min(2).max(140).optional(),
  city: z.string().trim().min(2).max(100).optional(),
  district: z.string().trim().min(2).max(100).optional(),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const refreshTokenSchema = z.object({
  refreshToken: z.string().min(1),
});
export type RefreshTokenInput = z.infer<typeof refreshTokenSchema>;

export const childCreateSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  birthDate: z.string().datetime({ offset: true }).or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).optional(),
  level: educationLevelSchema,
  schoolName: z.string().trim().max(150).optional(),
  notes: z.string().trim().max(1000).optional(),
});
export type ChildCreateInput = z.infer<typeof childCreateSchema>;

export const childUpdateSchema = childCreateSchema.partial();
export type ChildUpdateInput = z.infer<typeof childUpdateSchema>;

const nullableTrimmedString = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((val) => {
      if (val === undefined) return undefined;
      if (val === null || val === "") return null;
      return val;
    });

const safeHttpUrlSchema = z
  .string()
  .trim()
  .max(500)
  .nullable()
  .optional()
  .refine((val) => {
    if (val === undefined || val === null || val === "") return true;
    try {
      const parsed = new URL(val);
      return parsed.protocol === "http:" || parsed.protocol === "https:";
    } catch {
      return false;
    }
  }, "URL harus menggunakan http:// atau https://.")
  .transform((val) => {
    if (val === undefined) return undefined;
    if (val === null || val === "") return null;
    return val;
  });

const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2)
  .max(80)
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    "Slug hanya boleh berisi huruf kecil, angka, dan tanda hubung."
  );

export const providerProfileUpdateSchema = z.object({
  name: z.string().trim().min(2).max(140).optional(),
  slug: slugSchema.optional(),
  description: nullableTrimmedString(3000),
  educationBackground: nullableTrimmedString(2000),
  teachingMethod: nullableTrimmedString(2000),
  city: z.string().trim().min(2).max(100).optional(),
  district: z.string().trim().min(2).max(100).optional(),
  address: nullableTrimmedString(500),
  mapsUrl: safeHttpUrlSchema,
  whatsappNumber: nullableTrimmedString(30),
  bankName: nullableTrimmedString(100),
  bankAccountNumber: nullableTrimmedString(50),
  bankAccountHolder: nullableTrimmedString(120),
  isPublished: z.boolean().optional(),
});
export type ProviderProfileUpdateInput = z.infer<
  typeof providerProfileUpdateSchema
>;

export const tutorCreateSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  displayName: z.string().trim().min(2).max(120).optional(),
  email: z.string().trim().email().max(160),
  password: z.string().min(8).max(100),
  phone: nullableTrimmedString(25),
  bio: nullableTrimmedString(2000),
  education: nullableTrimmedString(1000),
  specialties: nullableTrimmedString(500),
  canManageAvailability: z.boolean().optional(),
});
export type TutorCreateInput = z.infer<typeof tutorCreateSchema>;

export const tutorUpdateSchema = z.object({
  displayName: z.string().trim().min(2).max(120).optional(),
  bio: nullableTrimmedString(2000),
  education: nullableTrimmedString(1000),
  specialties: nullableTrimmedString(500),
  canManageAvailability: z.boolean().optional(),
  isActive: z.boolean().optional(),
});
export type TutorUpdateInput = z.infer<typeof tutorUpdateSchema>;

const optionalPriceQuerySchema = z.preprocess(
  (val) => (val === "" || val === null ? undefined : val),
  z.coerce.number().int().min(0).optional()
);

const optionalBooleanQuerySchema = z.preprocess((val) => {
  if (typeof val === "boolean") return val;
  if (typeof val === "string") {
    const normalized = val.trim().toLowerCase();
    if (normalized === "true" || normalized === "1") return true;
    if (normalized === "false" || normalized === "0" || normalized === "")
      return false;
  }
  return val;
}, z.boolean().optional());

const optionalTrimmedQuerySchema = z.preprocess(
  (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
  z.string().trim().max(160).optional()
);

export const DISCOVERY_SORTS = [
  "recommended",
  "rating",
  "price_asc",
  "newest",
] as const;
export type DiscoverySort = (typeof DISCOVERY_SORTS)[number];

export const discoveryQuerySchema = paginationQuerySchema
  .extend({
    q: optionalTrimmedQuerySchema,
    city: optionalTrimmedQuerySchema,
    district: optionalTrimmedQuerySchema,
    subjectId: optionalTrimmedQuerySchema,
    level: z.preprocess(
      (val) => (val === "" ? undefined : val),
      educationLevelSchema.optional()
    ),
    type: z.preprocess(
      (val) => (val === "" ? undefined : val),
      programTypeSchema.optional()
    ),
    minPrice: optionalPriceQuerySchema,
    maxPrice: optionalPriceQuerySchema,
    verifiedOnly: optionalBooleanQuerySchema,
    sort: z.enum(DISCOVERY_SORTS).default("recommended"),
  })
  .superRefine((data, ctx) => {
    if (
      data.minPrice !== undefined &&
      data.maxPrice !== undefined &&
      data.minPrice > data.maxPrice
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["minPrice"],
        message: "Harga minimum tidak boleh melebihi harga maksimum.",
      });
    }
  });
export type DiscoveryQuery = z.infer<typeof discoveryQuerySchema>;

export const adminVerificationsQuerySchema = paginationQuerySchema.extend({
  status: z
    .union([verificationStatusSchema, z.literal("ALL")])
    .default("PENDING_VERIFICATION"),
});
export type AdminVerificationsQuery = z.infer<
  typeof adminVerificationsQuerySchema
>;

export const verificationDecisionSchema = z
  .object({
    decision: z.enum(["APPROVE", "REJECT"]),
    reason: z.string().trim().max(1000).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.decision === "REJECT" && !data.reason?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["reason"],
        message: "Alasan penolakan wajib diisi.",
      });
    }
  });
export type VerificationDecisionInput = z.infer<
  typeof verificationDecisionSchema
>;

export const subjectCreateSchema = z.object({
  name: z.string().trim().min(2).max(100),
  slug: slugSchema.optional(),
  description: nullableTrimmedString(500),
  isActive: z.boolean().optional(),
});
export type SubjectCreateInput = z.infer<typeof subjectCreateSchema>;

export const subjectUpdateSchema = subjectCreateSchema.partial();
export type SubjectUpdateInput = z.infer<typeof subjectUpdateSchema>;

export const platformSettingsUpdateSchema = z.object({
  platformFeePercent: z.number().finite().min(0).max(30).optional(),
  invoiceExpiryHours: z.number().int().min(1).max(168).optional(),
  manualVerificationHours: z.number().int().min(1).max(168).optional(),
});
export type PlatformSettingsUpdateInput = z.infer<
  typeof platformSettingsUpdateSchema
>;

function hasOverlappingWeeklyIntervals(
  intervals: Array<{ dayOfWeek: number; startMinute: number; endMinute: number; isActive?: boolean }>
): boolean {
  const byDay = new Map<number, Array<{ startMinute: number; endMinute: number }>>();
  for (const item of intervals) {
    if (item.isActive === false) continue;
    const list = byDay.get(item.dayOfWeek) ?? [];
    list.push({ startMinute: item.startMinute, endMinute: item.endMinute });
    byDay.set(item.dayOfWeek, list);
  }
  for (const list of byDay.values()) {
    list.sort((a, b) => a.startMinute - b.startMinute);
    for (let i = 1; i < list.length; i++) {
      if (list[i].startMinute < list[i - 1].endMinute) {
        return true;
      }
    }
  }
  return false;
}

export const scheduleRuleInputSchema = z
  .object({
    dayOfWeek: z.number().int().min(0).max(6),
    startMinute: z.number().int().min(0).max(1439),
    endMinute: z.number().int().min(1).max(1440),
  })
  .refine((r) => r.startMinute < r.endMinute, {
    message: "Jam selesai harus setelah jam mulai.",
    path: ["endMinute"],
  });
export type ScheduleRuleInput = z.infer<typeof scheduleRuleInputSchema>;

export const packageOptionInputSchema = z.object({
  id: z.string().trim().min(1).optional(),
  label: z.string().trim().min(1).max(80),
  sessionCount: z.number().int().min(1).max(100),
  price: z.number().int().min(0),
  isActive: z.boolean().optional(),
});
export type PackageOptionInput = z.infer<typeof packageOptionInputSchema>;

export const programCreateSchema = z
  .object({
    tutorId: z.string().trim().min(1),
    subjectId: z.string().trim().min(1),
    title: z.string().trim().min(2).max(160),
    description: nullableTrimmedString(3000),
    syllabus: nullableTrimmedString(4000),
    level: educationLevelSchema,
    type: programTypeSchema,
    maxStudents: z.number().int().min(1).max(200).optional(),
    durationMinutes: z.number().int().min(15).max(360).optional(),
    packagePrice: z.number().int().min(0).optional(),
    sessionsPerPackage: z.number().int().min(1).max(100).optional(),
    trialEnabled: z.boolean().default(false),
    trialPrice: z.number().int().min(0).default(0),
    isActive: z.boolean().default(true),
    scheduleRules: z.array(scheduleRuleInputSchema).max(7).optional(),
    packageOptions: z.array(packageOptionInputSchema).max(20).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.type === "GROUP") {
      if (!data.scheduleRules || data.scheduleRules.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["scheduleRules"],
          message: "Program grup wajib memiliki minimal 1 jadwal mingguan.",
        });
      } else if (hasOverlappingWeeklyIntervals(data.scheduleRules)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["scheduleRules"],
          message: "Terdapat jadwal mingguan yang bertabrakan.",
        });
      }
      if (data.packagePrice === undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["packagePrice"],
          message: "Harga paket wajib diisi untuk program grup.",
        });
      }
      if (data.maxStudents === undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["maxStudents"],
          message: "Kapasitas maksimal wajib diisi untuk program grup.",
        });
      }
    } else {
      if (data.scheduleRules && data.scheduleRules.length > 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["scheduleRules"],
          message: "Program privat tidak menggunakan jadwal kelas grup tetap.",
        });
      }
      const activeOptions = (data.packageOptions ?? []).filter(
        (opt) => opt.isActive !== false
      );
      if (activeOptions.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["packageOptions"],
          message: "Program privat wajib memiliki minimal 1 pilihan paket aktif.",
        });
      }
    }
  });
export type ProgramCreateInput = z.infer<typeof programCreateSchema>;

export const programUpdateSchema = z
  .object({
    tutorId: z.string().trim().min(1).optional(),
    subjectId: z.string().trim().min(1).optional(),
    title: z.string().trim().min(2).max(160).optional(),
    description: nullableTrimmedString(3000),
    syllabus: nullableTrimmedString(4000),
    level: educationLevelSchema.optional(),
    maxStudents: z.number().int().min(1).max(200).optional(),
    durationMinutes: z.number().int().min(15).max(360).optional(),
    packagePrice: z.number().int().min(0).optional(),
    sessionsPerPackage: z.number().int().min(1).max(100).optional(),
    trialEnabled: z.boolean().optional(),
    trialPrice: z.number().int().min(0).optional(),
    isActive: z.boolean().optional(),
    scheduleRules: z.array(scheduleRuleInputSchema).max(7).optional(),
    packageOptions: z.array(packageOptionInputSchema).max(20).optional(),
  })
  .superRefine((data, ctx) => {
    if (
      data.scheduleRules &&
      hasOverlappingWeeklyIntervals(data.scheduleRules)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["scheduleRules"],
        message: "Terdapat jadwal mingguan yang bertabrakan.",
      });
    }
  });
export type ProgramUpdateInput = z.infer<typeof programUpdateSchema>;

export const tutorAvailabilitySlotSchema = z
  .object({
    dayOfWeek: z.number().int().min(0).max(6),
    startMinute: z.number().int().min(0).max(1439),
    endMinute: z.number().int().min(1).max(1440),
    isActive: z.boolean().default(true),
  })
  .refine((s) => s.startMinute < s.endMinute, {
    message: "Jam selesai harus setelah jam mulai.",
    path: ["endMinute"],
  });
export type TutorAvailabilitySlotInput = z.infer<
  typeof tutorAvailabilitySlotSchema
>;

export const tutorAvailabilityUpdateSchema = z
  .object({
    slots: z.array(tutorAvailabilitySlotSchema).max(70),
  })
  .superRefine((data, ctx) => {
    if (hasOverlappingWeeklyIntervals(data.slots)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["slots"],
        message: "Terdapat jam ketersediaan aktif yang bertabrakan.",
      });
    }
  });
export type TutorAvailabilityUpdateInput = z.infer<
  typeof tutorAvailabilityUpdateSchema
>;

const dateOrIsoStringSchema = z
  .string()
  .trim()
  .refine(
    (val) =>
      /^\d{4}-\d{2}-\d{2}$/.test(val) || !Number.isNaN(Date.parse(val)),
    "Format tanggal tidak valid."
  );

export const tutorBlackoutCreateSchema = z.object({
  date: dateOrIsoStringSchema,
  reason: nullableTrimmedString(300),
});
export type TutorBlackoutCreateInput = z.infer<
  typeof tutorBlackoutCreateSchema
>;

export const privateSlotsQuerySchema = z.object({
  from: dateOrIsoStringSchema,
  to: dateOrIsoStringSchema,
});
export type PrivateSlotsQuery = z.infer<typeof privateSlotsQuerySchema>;
