"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Banknote, CheckCircle2, Eye, XCircle } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { RoleGuard } from "@/components/layout/RoleGuard";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  Modal,
  StatusBadge,
  Textarea,
} from "@/components/ui";
import { BlobDocumentModal } from "@/components/workspace/BlobDocumentModal";
import { ApiClientError, apiClient } from "@/lib/api-client";
import {
  EDUCATION_LEVEL_LABELS,
  ENROLLMENT_STATUS_LABELS,
  PROGRAM_TYPE_LABELS,
  formatDateTimeWib,
  formatIdr,
  formatIndonesianDate,
  getPaymentMethodLabel,
} from "@/lib/labels";
import type {
  EnrollmentItem,
  EnrollmentStatus,
  InvoiceListItem,
  PaginationMeta,
} from "@/lib/types";

type EnrollmentsTab = "payments" | "enrollments";

const PAGE_LIMIT = 20;

const ENROLLMENT_FILTERS: Array<{
  value: "" | EnrollmentStatus;
  label: string;
}> = [
  { value: "", label: "Semua" },
  { value: "ACTIVE", label: ENROLLMENT_STATUS_LABELS.ACTIVE },
  { value: "PENDING_PAYMENT", label: ENROLLMENT_STATUS_LABELS.PENDING_PAYMENT },
  { value: "COMPLETED", label: ENROLLMENT_STATUS_LABELS.COMPLETED },
  { value: "CANCELLED", label: ENROLLMENT_STATUS_LABELS.CANCELLED },
  { value: "EXPIRED", label: ENROLLMENT_STATUS_LABELS.EXPIRED },
];

function ProviderEnrollmentsContent() {
  const [activeTab, setActiveTab] = useState<EnrollmentsTab>("payments");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("tab") === "enrollments") {
      setActiveTab("enrollments");
    } else if (params.get("tab") === "payments") {
      setActiveTab("payments");
    }
  }, []);

  // Local payments state
  const [invoicePage, setInvoicePage] = useState(1);
  const [invoiceMeta, setInvoiceMeta] = useState<PaginationMeta | null>(null);
  const [invoices, setInvoices] = useState<InvoiceListItem[]>([]);
  const [loadingInvoices, setLoadingInvoices] = useState(true);
  const [invoiceError, setInvoiceError] = useState<string | null>(null);
  const [paymentFeedback, setPaymentFeedback] = useState<string | null>(null);
  const [paymentActionError, setPaymentActionError] = useState<string | null>(
    null
  );
  const [processingInvoiceId, setProcessingInvoiceId] = useState<string | null>(
    null
  );
  const [proofInvoice, setProofInvoice] = useState<InvoiceListItem | null>(null);
  const [rejectInvoice, setRejectInvoice] = useState<InvoiceListItem | null>(
    null
  );
  const [rejectReason, setRejectReason] = useState("");
  const [rejectError, setRejectError] = useState<string | null>(null);

  // Enrollments state
  const [statusFilter, setStatusFilter] = useState<"" | EnrollmentStatus>("");
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [enrollments, setEnrollments] = useState<EnrollmentItem[]>([]);
  const [loadingEnrollments, setLoadingEnrollments] = useState(true);
  const [enrollmentError, setEnrollmentError] = useState<string | null>(null);
  const [enrollmentFeedback, setEnrollmentFeedback] = useState<string | null>(
    null
  );
  const [cancelTarget, setCancelTarget] = useState<EnrollmentItem | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const loadInvoices = useCallback(async () => {
    setLoadingInvoices(true);
    setInvoiceError(null);
    try {
      const { items, meta: pageMeta } =
        await apiClient.getPaginated<InvoiceListItem[]>("/invoices", {
          query: {
            status: "AWAITING_VERIFICATION",
            page: invoicePage,
            limit: PAGE_LIMIT,
          },
        });
      if (items.length === 0 && invoicePage > 1 && (pageMeta?.total ?? 0) > 0) {
        setInvoicePage((p) => Math.max(1, p - 1));
        return;
      }
      setInvoices(items);
      setInvoiceMeta(
        pageMeta ?? { page: invoicePage, limit: PAGE_LIMIT, total: items.length }
      );
    } catch (err) {
      setInvoiceError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal memuat daftar pembayaran lokal."
      );
    } finally {
      setLoadingInvoices(false);
    }
  }, [invoicePage]);

  const loadEnrollments = useCallback(async () => {
    setLoadingEnrollments(true);
    setEnrollmentError(null);
    try {
      const { items, meta: pageMeta } =
        await apiClient.getPaginated<EnrollmentItem[]>("/enrollments", {
          query: {
            page,
            limit: PAGE_LIMIT,
            ...(statusFilter ? { status: statusFilter } : {}),
          },
        });
      setEnrollments(items);
      setMeta(pageMeta ?? { page, limit: PAGE_LIMIT, total: items.length });
    } catch (err) {
      setEnrollmentError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal memuat daftar pendaftaran murid."
      );
    } finally {
      setLoadingEnrollments(false);
    }
  }, [page, statusFilter]);

  useEffect(() => {
    loadInvoices();
  }, [loadInvoices]);

  useEffect(() => {
    loadEnrollments();
  }, [loadEnrollments]);

  const handleApproveManual = async (inv: InvoiceListItem) => {
    setProcessingInvoiceId(inv.id);
    setPaymentActionError(null);
    setPaymentFeedback(null);
    try {
      await apiClient.post(`/provider/invoices/${inv.id}/verify-manual`, {
        decision: "APPROVE",
      });
      setPaymentFeedback(
        `Transfer manual tagihan ${inv.invoiceNumber} disetujui dan kelas kini Aktif.`
      );
      await Promise.all([loadInvoices(), loadEnrollments()]);
    } catch (err) {
      setPaymentActionError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal menyetujui bukti transfer."
      );
    } finally {
      setProcessingInvoiceId(null);
    }
  };

  const handleRejectManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectInvoice) return;
    if (!rejectReason.trim()) {
      setRejectError("Alasan penolakan wajib diisi.");
      return;
    }
    setProcessingInvoiceId(rejectInvoice.id);
    setRejectError(null);
    setPaymentFeedback(null);
    try {
      await apiClient.post(
        `/provider/invoices/${rejectInvoice.id}/verify-manual`,
        {
          decision: "REJECT",
          reason: rejectReason.trim(),
        }
      );
      setPaymentFeedback(
        `Bukti transfer tagihan ${rejectInvoice.invoiceNumber} ditolak. Orang tua diberi waktu tambahan 24 jam.`
      );
      setRejectInvoice(null);
      setRejectReason("");
      await Promise.all([loadInvoices(), loadEnrollments()]);
    } catch (err) {
      setRejectError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal menolak bukti transfer."
      );
    } finally {
      setProcessingInvoiceId(null);
    }
  };

  const handleConfirmCash = async (inv: InvoiceListItem) => {
    setProcessingInvoiceId(inv.id);
    setPaymentActionError(null);
    setPaymentFeedback(null);
    try {
      await apiClient.post(`/provider/invoices/${inv.id}/confirm-cash`);
      setPaymentFeedback(
        `Pembayaran tunai tagihan ${inv.invoiceNumber} dikonfirmasi dan kwitansi telah terbit.`
      );
      await Promise.all([loadInvoices(), loadEnrollments()]);
    } catch (err) {
      setPaymentActionError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal mengonfirmasi pembayaran tunai."
      );
    } finally {
      setProcessingInvoiceId(null);
    }
  };

  const handleCancelEnrollment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelTarget) return;
    if (!cancelReason.trim()) {
      setCancelError("Alasan pembatalan wajib diisi.");
      return;
    }
    setCancelling(true);
    setCancelError(null);
    setEnrollmentFeedback(null);
    try {
      await apiClient.post(`/enrollments/${cancelTarget.id}/cancel`, {
        reason: cancelReason.trim(),
      });
      setEnrollmentFeedback(
        `Pendaftaran ${cancelTarget.child.fullName} pada ${cancelTarget.program.title} telah dibatalkan.`
      );
      setCancelTarget(null);
      setCancelReason("");
      await Promise.all([loadEnrollments(), loadInvoices()]);
    } catch (err) {
      setCancelError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal membatalkan pendaftaran."
      );
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 md:py-10">
      <div className="space-y-1">
        <h1 className="font-serif text-3xl font-semibold text-sumi">
          Pendaftaran & Pembayaran Lokal
        </h1>
        <p className="text-sm text-sumi-muted">
          Verifikasi bukti transfer manual, konfirmasi pembayaran tunai di
          tempat, dan pantau status seluruh murid terdaftar.
        </p>
      </div>

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="Bagian pendaftaran penyedia"
        className="flex flex-wrap gap-2 border-b border-sand-line pb-3"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "payments"}
          onClick={() => setActiveTab("payments")}
          className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg border px-4 py-2 text-sm font-semibold transition-colors ${
            activeTab === "payments"
              ? "border-sumi bg-sumi text-warm"
              : "border-sand-border bg-warm text-sumi hover:bg-sand"
          }`}
        >
          <span>Konfirmasi Pembayaran Lokal</span>
          <Badge tone={activeTab === "payments" ? "terracotta" : "amber"}>
            {invoiceMeta?.total ?? invoices.length}
          </Badge>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "enrollments"}
          onClick={() => setActiveTab("enrollments")}
          className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg border px-4 py-2 text-sm font-semibold transition-colors ${
            activeTab === "enrollments"
              ? "border-sumi bg-sumi text-warm"
              : "border-sand-border bg-warm text-sumi hover:bg-sand"
          }`}
        >
          <span>Daftar Pendaftaran Murid</span>
        </button>
      </div>

      {activeTab === "payments" ? (
        <div role="tabpanel" className="space-y-4">
          {paymentFeedback ? (
            <p
              role="status"
              className="rounded-lg border border-matcha/30 bg-matcha-tint px-4 py-3 text-sm font-medium text-matcha-ink"
            >
              {paymentFeedback}
            </p>
          ) : null}
          {paymentActionError ? (
            <p
              role="alert"
              className="rounded-lg border border-danger/30 bg-danger-tint px-4 py-3 text-sm font-medium text-danger"
            >
              {paymentActionError}
            </p>
          ) : null}

          {loadingInvoices ? (
            <LoadingState label="Memuat pembayaran yang menunggu verifikasi..." />
          ) : invoiceError ? (
            <ErrorState message={invoiceError} onRetry={loadInvoices} />
          ) : invoices.length === 0 ? (
            <EmptyState
              title="Tidak ada pembayaran lokal yang menunggu"
              description="Bukti transfer manual atau permintaan bayar tunai di tempat akan muncul di sini."
            />
          ) : (
            <ul className="space-y-4">
              {invoices.map((inv) => {
                const isManual = inv.paymentMethod === "MANUAL_TRANSFER";
                const isCash = inv.paymentMethod === "CASH_ON_SITE";
                const busy = processingInvoiceId === inv.id;
                return (
                  <li key={inv.id}>
                    <Card className="space-y-4">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <StatusBadge status={inv.status} domain="invoice" />
                            <Badge tone="sumi">
                              {getPaymentMethodLabel(inv.paymentMethod)}
                            </Badge>
                            {inv.enrollment.isTrial ? (
                              <Badge tone="matcha">Trial</Badge>
                            ) : null}
                          </div>
                          <h2 className="font-serif text-xl font-semibold text-sumi">
                            {inv.enrollment.program.title}
                          </h2>
                          <p className="text-sm text-sumi-muted">
                            {inv.invoiceNumber}, murid{" "}
                            <strong className="text-sumi">
                              {inv.enrollment.child.fullName}
                            </strong>
                          </p>
                          <p className="text-xs text-sumi-stone">
                            Batas konfirmasi: {formatDateTimeWib(inv.expiresAt)}
                          </p>
                        </div>

                        <p className="font-serif text-2xl font-bold text-sumi tabular-nums">
                          {formatIdr(inv.amount)}
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-2.5 border-t border-sand-line pt-3">
                        {isManual && inv.transferProofUrl ? (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setProofInvoice(inv)}
                          >
                            <Eye className="h-4 w-4" aria-hidden="true" />
                            Lihat Bukti Transfer
                          </Button>
                        ) : null}

                        {isManual ? (
                          <>
                            <Button
                              size="sm"
                              loading={busy}
                              disabled={busy}
                              onClick={() => handleApproveManual(inv)}
                            >
                              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                              Setujui Transfer
                            </Button>
                            <Button
                              variant="danger"
                              size="sm"
                              disabled={busy}
                              onClick={() => {
                                setRejectInvoice(inv);
                                setRejectReason("");
                                setRejectError(null);
                              }}
                            >
                              <XCircle className="h-4 w-4" aria-hidden="true" />
                              Tolak Bukti
                            </Button>
                          </>
                        ) : isCash ? (
                          <Button
                            size="sm"
                            loading={busy}
                            disabled={busy}
                            onClick={() => handleConfirmCash(inv)}
                          >
                            <Banknote className="h-4 w-4" aria-hidden="true" />
                            Konfirmasi Tunai Diterima
                          </Button>
                        ) : null}
                      </div>
                    </Card>
                  </li>
                );
              })}
            </ul>
          )}

          {!loadingInvoices &&
          !invoiceError &&
          invoiceMeta &&
          invoiceMeta.total > invoiceMeta.limit ? (
            <nav
              aria-label="Navigasi halaman pembayaran lokal"
              className="flex flex-wrap items-center justify-between gap-3 border-t border-sand-line pt-4"
            >
              <p className="text-xs text-sumi-stone">
                Halaman {invoiceMeta.page} dari{" "}
                {Math.max(1, Math.ceil(invoiceMeta.total / invoiceMeta.limit))}{" "}
                ({invoiceMeta.total} tagihan)
              </p>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={invoicePage <= 1}
                  onClick={() => setInvoicePage((p) => Math.max(1, p - 1))}
                >
                  Sebelumnya
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={
                    invoicePage >=
                    Math.ceil(invoiceMeta.total / invoiceMeta.limit)
                  }
                  onClick={() => setInvoicePage((p) => p + 1)}
                >
                  Berikutnya
                </Button>
              </div>
            </nav>
          ) : null}
        </div>
      ) : (
        <div role="tabpanel" className="space-y-4">
          {enrollmentFeedback ? (
            <p
              role="status"
              className="rounded-lg border border-matcha/30 bg-matcha-tint px-4 py-3 text-sm font-medium text-matcha-ink"
            >
              {enrollmentFeedback}
            </p>
          ) : null}

          <div
            role="group"
            aria-label="Filter status pendaftaran"
            className="flex flex-wrap gap-2"
          >
            {ENROLLMENT_FILTERS.map((opt) => {
              const active = statusFilter === opt.value;
              return (
                <button
                  key={opt.value || "ALL"}
                  type="button"
                  onClick={() => {
                    setStatusFilter(opt.value);
                    setPage(1);
                  }}
                  className={`min-h-[44px] rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors ${
                    active
                      ? "border-sumi bg-sumi text-warm"
                      : "border-sand-border bg-warm text-sumi hover:bg-sand"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {loadingEnrollments ? (
            <LoadingState label="Memuat daftar pendaftaran murid..." />
          ) : enrollmentError ? (
            <ErrorState message={enrollmentError} onRetry={loadEnrollments} />
          ) : enrollments.length === 0 ? (
            <EmptyState
              title="Belum ada pendaftaran pada filter ini"
              description="Pendaftaran baru dari orang tua akan muncul otomatis di sini."
            />
          ) : (
            <ul className="space-y-3.5">
              {enrollments.map((item) => {
                const canCancel =
                  item.status === "ACTIVE" || item.status === "PENDING_PAYMENT";
                return (
                  <li key={item.id}>
                    <Card className="space-y-3">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <StatusBadge
                              status={item.status}
                              domain="enrollment"
                            />
                            <Badge tone="sumi">
                              {PROGRAM_TYPE_LABELS[item.program.type]}
                            </Badge>
                            {item.isTrial ? (
                              <Badge tone="matcha">Trial</Badge>
                            ) : null}
                          </div>
                          <h2 className="font-serif text-xl font-semibold text-sumi">
                            {item.program.title}
                          </h2>
                          <p className="text-sm text-sumi-muted">
                            Murid:{" "}
                            <strong className="text-sumi">
                              {item.child.fullName}
                            </strong>{" "}
                            ({EDUCATION_LEVEL_LABELS[item.child.level]}), tutor{" "}
                            {item.program.tutor.displayName}
                          </p>
                          <p className="text-xs text-sumi-stone">
                            Kuota: {item.consumedSessions}/{item.totalSessions}{" "}
                            sesi
                            {item.startAt
                              ? `, mulai ${formatIndonesianDate(item.startAt)}`
                              : ""}
                          </p>
                        </div>

                        <div className="sm:text-right">
                          <p className="font-serif text-2xl font-bold text-sumi tabular-nums">
                            {formatIdr(item.price, { freeLabel: true })}
                          </p>
                          {item.invoice ? (
                            <p className="text-xs text-sumi-stone">
                              {item.invoice.invoiceNumber}
                            </p>
                          ) : null}
                        </div>
                      </div>

                      {item.cancelReason ? (
                        <p className="rounded-lg bg-sand/60 px-3 py-2 text-xs text-sumi-muted">
                          Alasan pembatalan: {item.cancelReason}
                        </p>
                      ) : null}

                      {canCancel ? (
                        <div className="flex justify-end border-t border-sand-line pt-3">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-danger hover:bg-danger-tint"
                            onClick={() => {
                              setCancelTarget(item);
                              setCancelReason("");
                              setCancelError(null);
                            }}
                          >
                            <XCircle className="h-4 w-4" aria-hidden="true" />
                            Batalkan Pendaftaran
                          </Button>
                        </div>
                      ) : null}
                    </Card>
                  </li>
                );
              })}
            </ul>
          )}

          {!loadingEnrollments &&
          !enrollmentError &&
          meta &&
          meta.total > meta.limit ? (
            <nav
              aria-label="Navigasi halaman pendaftaran murid"
              className="flex flex-wrap items-center justify-between gap-3 border-t border-sand-line pt-4"
            >
              <p className="text-xs text-sumi-stone">
                Halaman {meta.page} dari{" "}
                {Math.max(1, Math.ceil(meta.total / meta.limit))} ({meta.total}{" "}
                pendaftaran)
              </p>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Sebelumnya
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= Math.ceil(meta.total / meta.limit)}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Berikutnya
                </Button>
              </div>
            </nav>
          ) : null}
        </div>
      )}

      {/* Proof blob modal */}
      <BlobDocumentModal
        open={proofInvoice !== null}
        onClose={() => setProofInvoice(null)}
        title={
          proofInvoice
            ? `Bukti Transfer ${proofInvoice.invoiceNumber}`
            : "Bukti Transfer"
        }
        fileUrl={proofInvoice?.transferProofUrl ?? null}
        fileName={
          proofInvoice ? `bukti-${proofInvoice.invoiceNumber}` : undefined
        }
      />

      {/* Reject manual transfer modal */}
      <Modal
        open={rejectInvoice !== null}
        onClose={() => setRejectInvoice(null)}
        title="Tolak Bukti Transfer"
        description={
          rejectInvoice ? `Tagihan ${rejectInvoice.invoiceNumber}` : undefined
        }
        size="sm"
      >
        <form onSubmit={handleRejectManual} className="space-y-4">
          <p className="text-sm text-sumi-muted">
            Jelaskan alasan penolakan agar orang tua dapat mengunggah ulang
            bukti transfer yang sesuai dalam 24 jam.
          </p>
          <Textarea
            label="Alasan Penolakan"
            rows={3}
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            placeholder="Contoh: Nominal belum sesuai atau foto bukti buram."
            required
          />
          {rejectError ? (
            <p role="alert" className="text-sm font-medium text-danger">
              {rejectError}
            </p>
          ) : null}
          <div className="flex justify-end gap-2.5">
            <Button
              variant="outline"
              onClick={() => setRejectInvoice(null)}
              disabled={processingInvoiceId === rejectInvoice?.id}
            >
              Batal
            </Button>
            <Button
              type="submit"
              variant="danger"
              loading={processingInvoiceId === rejectInvoice?.id}
              disabled={processingInvoiceId === rejectInvoice?.id}
            >
              Tolak Bukti Transfer
            </Button>
          </div>
        </form>
      </Modal>

      {/* Cancel enrollment modal */}
      <Modal
        open={cancelTarget !== null}
        onClose={() => setCancelTarget(null)}
        title="Batalkan Pendaftaran Murid"
        description={
          cancelTarget
            ? `${cancelTarget.child.fullName}, ${cancelTarget.program.title}`
            : undefined
        }
        size="sm"
      >
        <form onSubmit={handleCancelEnrollment} className="space-y-4">
          <Textarea
            label="Alasan Pembatalan (wajib)"
            rows={3}
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="Contoh: Kelas penuh atau jadwal pengajar berubah."
            required
          />
          {cancelError ? (
            <p role="alert" className="text-sm font-medium text-danger">
              {cancelError}
            </p>
          ) : null}
          <div className="flex justify-end gap-2.5">
            <Button
              variant="outline"
              onClick={() => setCancelTarget(null)}
              disabled={cancelling}
            >
              Kembali
            </Button>
            <Button
              type="submit"
              variant="danger"
              loading={cancelling}
              disabled={cancelling}
            >
              Ya, Batalkan
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export default function ProviderEnrollmentsPage() {
  return (
    <AppShell mode="provider">
      <RoleGuard allowedRoles={["PROVIDER_OWNER"]}>
        <ProviderEnrollmentsContent />
      </RoleGuard>
    </AppShell>
  );
}
