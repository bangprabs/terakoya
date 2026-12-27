"use client";

import React, { useEffect, useId, useRef } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Inbox,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  X,
} from "lucide-react";
import {
  ATTENDANCE_STATUS_LABELS,
  ENROLLMENT_STATUS_LABELS,
  INVOICE_STATUS_LABELS,
  PAYOUT_STATUS_LABELS,
  SESSION_STATUS_LABELS,
  VERIFICATION_STATUS_LABELS,
} from "@/lib/labels";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "outline"
  | "ghost"
  | "danger";
export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary:
    "bg-terracotta text-warm hover:bg-terracotta-dark active:bg-terracotta-ink border border-transparent",
  secondary:
    "bg-sumi text-warm hover:bg-sumi-soft active:bg-sumi border border-transparent",
  outline:
    "bg-warm text-sumi border border-sand-border hover:bg-sand active:bg-sand-dark",
  ghost:
    "bg-transparent text-sumi hover:bg-sand active:bg-sand-dark border border-transparent",
  danger:
    "bg-danger text-warm hover:opacity-90 active:opacity-100 border border-transparent",
};

const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: "min-h-[44px] px-3.5 py-2 text-sm",
  md: "min-h-[44px] px-5 py-2.5 text-sm",
  lg: "min-h-[48px] px-6 py-3 text-base",
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = "primary",
      size = "md",
      loading = false,
      disabled,
      className = "",
      type = "button",
      children,
      ...props
    },
    ref
  ) => {
    const isDisabled = disabled || loading;
    return (
      <button
        ref={ref}
        type={type}
        disabled={isDisabled}
        className={`inline-flex items-center justify-center gap-2 rounded-lg font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-terracotta focus-visible:ring-offset-2 focus-visible:ring-offset-washi disabled:opacity-55 ${BUTTON_VARIANTS[variant]} ${BUTTON_SIZES[size]} ${className}`.trim()}
        {...props}
      >
        {loading ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : null}
        {children}
      </button>
    );
  }
);
Button.displayName = "Button";

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  padding?: "none" | "sm" | "md" | "lg";
}

const CARD_PADDINGS: Record<NonNullable<CardProps["padding"]>, string> = {
  none: "",
  sm: "p-4",
  md: "p-5 sm:p-6",
  lg: "p-6 sm:p-8",
};

export function Card({
  padding = "md",
  className = "",
  children,
  ...props
}: CardProps) {
  return (
    <div
      className={`rounded-xl border border-sand-line bg-warm ${CARD_PADDINGS[padding]} ${className}`.trim()}
      {...props}
    >
      {children}
    </div>
  );
}

export type BadgeTone = "neutral" | "matcha" | "amber" | "danger" | "sumi" | "terracotta";

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
}

const BADGE_TONES: Record<BadgeTone, string> = {
  neutral: "bg-sand text-sumi-stone border-sand-line",
  matcha: "bg-matcha-tint text-matcha-ink border-matcha/30",
  amber: "bg-amberink-tint text-amberink border-amberink/30",
  danger: "bg-danger-tint text-danger border-danger/30",
  sumi: "bg-sumi/10 text-sumi border-sumi/20",
  terracotta: "bg-terracotta-tint text-terracotta-ink border-terracotta/30",
};

export function Badge({
  tone = "neutral",
  className = "",
  children,
  ...props
}: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold leading-tight ${BADGE_TONES[tone]} ${className}`.trim()}
      {...props}
    >
      {children}
    </span>
  );
}

export type StatusBadgeDomain =
  | "verification"
  | "payout"
  | "enrollment"
  | "invoice"
  | "session"
  | "attendance";

interface StatusMetaEntry {
  label: string;
  tone: BadgeTone;
  icon: "verified" | "pending" | "unverified" | "danger" | "active";
}

const DOMAIN_STATUS_META: Record<StatusBadgeDomain, Record<string, StatusMetaEntry>> = {
  verification: {
    VERIFIED: { label: VERIFICATION_STATUS_LABELS.VERIFIED, tone: "matcha", icon: "verified" },
    PENDING_VERIFICATION: { label: VERIFICATION_STATUS_LABELS.PENDING_VERIFICATION, tone: "amber", icon: "pending" },
    UNVERIFIED: { label: VERIFICATION_STATUS_LABELS.UNVERIFIED, tone: "neutral", icon: "unverified" },
    REJECTED: { label: VERIFICATION_STATUS_LABELS.REJECTED, tone: "danger", icon: "danger" },
  },
  payout: {
    PENDING: { label: PAYOUT_STATUS_LABELS.PENDING, tone: "amber", icon: "pending" },
    COMPLETED: { label: PAYOUT_STATUS_LABELS.COMPLETED, tone: "matcha", icon: "active" },
    REJECTED: { label: PAYOUT_STATUS_LABELS.REJECTED, tone: "danger", icon: "danger" },
  },
  enrollment: {
    PENDING_PAYMENT: { label: ENROLLMENT_STATUS_LABELS.PENDING_PAYMENT, tone: "amber", icon: "pending" },
    ACTIVE: { label: ENROLLMENT_STATUS_LABELS.ACTIVE, tone: "matcha", icon: "active" },
    COMPLETED: { label: ENROLLMENT_STATUS_LABELS.COMPLETED, tone: "matcha", icon: "active" },
    CANCELLED: { label: ENROLLMENT_STATUS_LABELS.CANCELLED, tone: "danger", icon: "danger" },
    EXPIRED: { label: ENROLLMENT_STATUS_LABELS.EXPIRED, tone: "neutral", icon: "unverified" },
  },
  invoice: {
    UNPAID: { label: INVOICE_STATUS_LABELS.UNPAID, tone: "amber", icon: "pending" },
    AWAITING_VERIFICATION: { label: INVOICE_STATUS_LABELS.AWAITING_VERIFICATION, tone: "amber", icon: "pending" },
    PAID: { label: INVOICE_STATUS_LABELS.PAID, tone: "matcha", icon: "active" },
    EXPIRED: { label: INVOICE_STATUS_LABELS.EXPIRED, tone: "neutral", icon: "unverified" },
    CANCELLED: { label: INVOICE_STATUS_LABELS.CANCELLED, tone: "danger", icon: "danger" },
    REFUNDED: { label: INVOICE_STATUS_LABELS.REFUNDED, tone: "sumi", icon: "unverified" },
  },
  session: {
    SCHEDULED: { label: SESSION_STATUS_LABELS.SCHEDULED, tone: "sumi", icon: "pending" },
    COMPLETED: { label: SESSION_STATUS_LABELS.COMPLETED, tone: "matcha", icon: "active" },
    CANCELLED: { label: SESSION_STATUS_LABELS.CANCELLED, tone: "danger", icon: "danger" },
    RESCHEDULED: { label: SESSION_STATUS_LABELS.RESCHEDULED, tone: "amber", icon: "pending" },
  },
  attendance: {
    PRESENT: { label: ATTENDANCE_STATUS_LABELS.PRESENT, tone: "matcha", icon: "active" },
    LATE: { label: ATTENDANCE_STATUS_LABELS.LATE, tone: "amber", icon: "pending" },
    EXCUSED: { label: ATTENDANCE_STATUS_LABELS.EXCUSED, tone: "sumi", icon: "unverified" },
    ABSENT: { label: ATTENDANCE_STATUS_LABELS.ABSENT, tone: "danger", icon: "danger" },
  },
};

const STATUS_META: Record<string, StatusMetaEntry> = {
  ...DOMAIN_STATUS_META.attendance,
  ...DOMAIN_STATUS_META.session,
  ...DOMAIN_STATUS_META.invoice,
  ...DOMAIN_STATUS_META.enrollment,
  ...DOMAIN_STATUS_META.payout,
  ...DOMAIN_STATUS_META.verification,
};

export function StatusBadge({
  status,
  domain,
  className = "",
}: {
  status: string;
  domain?: StatusBadgeDomain;
  className?: string;
}) {
  const meta =
    (domain ? DOMAIN_STATUS_META[domain]?.[status] : undefined) ??
    STATUS_META[status] ?? {
      label: status,
      tone: "neutral" as BadgeTone,
      icon: "unverified" as const,
    };

  return (
    <Badge tone={meta.tone} className={className}>
      {meta.icon === "verified" ? (
        <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      ) : meta.icon === "pending" ? (
        <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      ) : meta.icon === "danger" ? (
        <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      ) : meta.icon === "active" ? (
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      ) : (
        <ShieldOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      )}
      <span>{meta.label}</span>
    </Badge>
  );
}

const CONTROL_BASE =
  "w-full min-h-[44px] rounded-lg border bg-warm px-3.5 py-2.5 text-sm text-sumi placeholder:text-sumi-stone/75 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-terracotta focus-visible:border-terracotta disabled:bg-sand disabled:text-sumi-stone";

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  helperText?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ label, error, helperText, id, className = "", ...props }, ref) => {
    const generatedId = useId();
    const inputId = id ?? generatedId;
    const messageId = `${inputId}-msg`;

    return (
      <div className="space-y-1.5">
        {label ? (
          <label
            htmlFor={inputId}
            className="block text-sm font-semibold text-sumi"
          >
            {label}
          </label>
        ) : null}
        <input
          ref={ref}
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || helperText ? messageId : undefined}
          className={`${CONTROL_BASE} ${error ? "border-danger" : "border-sand-border"} ${className}`.trim()}
          {...props}
        />
        {error ? (
          <p id={messageId} role="alert" className="text-xs font-medium text-danger">
            {error}
          </p>
        ) : helperText ? (
          <p id={messageId} className="text-xs text-sumi-muted">
            {helperText}
          </p>
        ) : null}
      </div>
    );
  }
);
Input.displayName = "Input";

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectProps
  extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
  helperText?: string;
  options?: SelectOption[];
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  (
    { label, error, helperText, id, options, children, className = "", ...props },
    ref
  ) => {
    const generatedId = useId();
    const selectId = id ?? generatedId;
    const messageId = `${selectId}-msg`;

    return (
      <div className="space-y-1.5">
        {label ? (
          <label
            htmlFor={selectId}
            className="block text-sm font-semibold text-sumi"
          >
            {label}
          </label>
        ) : null}
        <select
          ref={ref}
          id={selectId}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || helperText ? messageId : undefined}
          className={`${CONTROL_BASE} ${error ? "border-danger" : "border-sand-border"} ${className}`.trim()}
          {...props}
        >
          {options
            ? options.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))
            : children}
        </select>
        {error ? (
          <p id={messageId} role="alert" className="text-xs font-medium text-danger">
            {error}
          </p>
        ) : helperText ? (
          <p id={messageId} className="text-xs text-sumi-muted">
            {helperText}
          </p>
        ) : null}
      </div>
    );
  }
);
Select.displayName = "Select";

export interface TextareaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
  helperText?: string;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ label, error, helperText, id, className = "", rows = 4, ...props }, ref) => {
    const generatedId = useId();
    const textareaId = id ?? generatedId;
    const messageId = `${textareaId}-msg`;

    return (
      <div className="space-y-1.5">
        {label ? (
          <label
            htmlFor={textareaId}
            className="block text-sm font-semibold text-sumi"
          >
            {label}
          </label>
        ) : null}
        <textarea
          ref={ref}
          id={textareaId}
          rows={rows}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || helperText ? messageId : undefined}
          className={`${CONTROL_BASE} min-h-[100px] ${error ? "border-danger" : "border-sand-border"} ${className}`.trim()}
          {...props}
        />
        {error ? (
          <p id={messageId} role="alert" className="text-xs font-medium text-danger">
            {error}
          </p>
        ) : helperText ? (
          <p id={messageId} className="text-xs text-sumi-muted">
            {helperText}
          </p>
        ) : null}
      </div>
    );
  }
);
Textarea.displayName = "Textarea";

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  size?: "sm" | "md" | "lg";
}

const MODAL_SIZES: Record<NonNullable<ModalProps["size"]>, string> = {
  sm: "max-w-md",
  md: "max-w-xl",
  lg: "max-w-3xl",
};

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  size = "md",
}: ModalProps) {
  const titleId = useId();
  const descriptionId = useId();
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
      }
    };
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = prevOverflow;
      previousFocusRef.current?.focus();
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4"
      role="presentation"
    >
      <div
        className="fixed inset-0 bg-sumi/55"
        aria-hidden="true"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        className={`relative z-10 w-full ${MODAL_SIZES[size]} max-h-[90dvh] overflow-y-auto rounded-t-2xl border border-sand-line bg-warm p-5 sm:rounded-xl sm:p-6`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-sand-line pb-4">
          <div className="space-y-1">
            <h2
              id={titleId}
              className="font-serif text-xl font-semibold text-sumi"
            >
              {title}
            </h2>
            {description ? (
              <p id={descriptionId} className="text-sm text-sumi-muted">
                {description}
              </p>
            ) : null}
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-transparent text-sumi hover:bg-sand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-terracotta"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <div className="pt-5">{children}</div>
      </div>
    </div>
  );
}

export function LoadingState({
  label = "Memuat data...",
  className = "",
}: {
  label?: string;
  className?: string;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex flex-col items-center justify-center gap-3 rounded-xl border border-sand-line bg-warm px-6 py-12 text-center ${className}`.trim()}
    >
      <Loader2
        className="h-6 w-6 animate-spin text-terracotta"
        aria-hidden="true"
      />
      <p className="text-sm font-medium text-sumi-muted">{label}</p>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
  className = "",
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-sand-border bg-sand/40 px-6 py-12 text-center ${className}`.trim()}
    >
      <Inbox className="h-7 w-7 text-sumi-stone" aria-hidden="true" />
      <div className="max-w-md space-y-1">
        <h3 className="font-serif text-lg font-semibold text-sumi">{title}</h3>
        <p className="text-sm text-sumi-muted">{description}</p>
      </div>
      {action ? <div className="pt-2">{action}</div> : null}
    </div>
  );
}

export function ErrorState({
  title = "Gagal memuat data",
  message,
  onRetry,
  className = "",
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={`flex flex-col items-center justify-center gap-3 rounded-xl border border-danger/30 bg-danger-tint px-6 py-10 text-center ${className}`.trim()}
    >
      <AlertCircle className="h-6 w-6 text-danger" aria-hidden="true" />
      <div className="max-w-md space-y-1">
        <h3 className="font-serif text-lg font-semibold text-danger">{title}</h3>
        <p className="text-sm text-sumi">{message}</p>
      </div>
      {onRetry ? (
        <Button variant="outline" size="sm" onClick={onRetry}>
          Coba Lagi
        </Button>
      ) : null}
    </div>
  );
}
