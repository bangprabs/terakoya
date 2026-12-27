"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { RefreshCw, Star, XCircle } from "lucide-react";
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
import { ApiClientError, apiClient } from "@/lib/api-client";
import {
  EDUCATION_LEVEL_LABELS,
  ENROLLMENT_STATUS_LABELS,
  PROGRAM_TYPE_LABELS,
  formatIdr,
  formatIndonesianDate,
  formatSessionTimeRangeWib,
  getJakartaTodayKey,
} from "@/lib/labels";
import type {
  BookingResult,
  EnrollmentItem,
  EnrollmentStatus,
  PackageOptionItem,
  PaginationMeta,
  PrivateSlot,
  PublicProviderShowcase,
} from "@/lib/types";

const PAGE_LIMIT = 20;

const STATUS_FILTERS: Array<{ value: "" | EnrollmentStatus; label: string }> = [
  { value: "", label: "Semua" },
  { value: "ACTIVE", label: ENROLLMENT_STATUS_LABELS.ACTIVE },
  { value: "PENDING_PAYMENT", label: ENROLLMENT_STATUS_LABELS.PENDING_PAYMENT },
  { value: "COMPLETED", label: ENROLLMENT_STATUS_LABELS.COMPLETED },
  { value: "CANCELLED", label: ENROLLMENT_STATUS_LABELS.CANCELLED },
  { value: "EXPIRED", label: ENROLLMENT_STATUS_LABELS.EXPIRED },
];

function ParentBookingsContent() {
  const router = useRouter();
  const [statusFilter, setStatusFilter] = useState<"" | EnrollmentStatus>("");
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [enrollments, setEnrollments] = useState<EnrollmentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [renewingId, setRenewingId] = useState<string | null>(null);

  // Private renewal modal
  const [privateRenewTarget, setPrivateRenewTarget] =
    useState<EnrollmentItem | null>(null);
  const [renewPackages, setRenewPackages] = useState<PackageOptionItem[]>([]);
  const [selectedRenewPkgId, setSelectedRenewPkgId] = useState("");
  const [renewSlots, setRenewSlots] = useState<PrivateSlot[]>([]);
  const [selectedRenewStartAt, setSelectedRenewStartAt] = useState("");
  const [loadingRenewOptions, setLoadingRenewOptions] = useState(false);
  const [renewModalError, setRenewModalError] = useState<string | null>(null);

  // Cancel modal
  const [cancelTarget, setCancelTarget] = useState<EnrollmentItem | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  // Review modal
  const [reviewTarget, setReviewTarget] = useState<EnrollmentItem | null>(null);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [savingReview, setSavingReview] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

  const loadEnrollments = useCallback(async () => {
    setLoading(true);
    setError(null);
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
      setMeta(
        pageMeta ?? { page, limit: PAGE_LIMIT, total: items.length }
      );
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal memuat daftar pendaftaran."
      );
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter]);

  useEffect(() => {
    loadEnrollments();
  }, [loadEnrollments]);

  const handleRenewGroup = async (enrollment: EnrollmentItem) => {
    setRenewingId(enrollment.id);
    setActionError(null);
    try {
      const result = await apiClient.post<BookingResult>(
        `/enrollments/${enrollment.id}/renew`,
        {}
      );
      if (result.invoice) {
        router.push(`/invoices/${result.invoice.id}`);
      } else {
        setFeedback("Perpanjangan kelas berhasil diaktifkan.");
        loadEnrollments();
      }
    } catch (err) {
      setActionError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal memperpanjang paket kelas grup."
      );
    } finally {
      setRenewingId(null);
    }
  };

  const openPrivateRenewModal = async (enrollment: EnrollmentItem) => {
    setPrivateRenewTarget(enrollment);
    setRenewPackages([]);
    setRenewSlots([]);
    setSelectedRenewPkgId(enrollment.packageOption?.id ?? "");
    setSelectedRenewStartAt("");
    setRenewModalError(null);
    setLoadingRenewOptions(true);
    try {
      const [showcase, slots] = await Promise.all([
        apiClient.get<PublicProviderShowcase>(
          `/public/providers/${encodeURIComponent(enrollment.provider.slug)}`
        ),
        apiClient.get<PrivateSlot[]>(
          `/public/programs/${enrollment.programId}/private-slots`,
          { query: { from: getJakartaTodayKey(0), to: getJakartaTodayKey(28) } }
        ),
      ]);
      const matchingProgram = showcase.programs.find(
        (p) => p.id === enrollment.programId
      );
      const options = matchingProgram?.packageOptions ?? [];
      setRenewPackages(options);
      setSelectedRenewPkgId(
        options.some((o) => o.id === enrollment.packageOption?.id)
          ? (enrollment.packageOption?.id ?? "")
          : (options[0]?.id ?? "")
      );
      setRenewSlots(slots);
      setSelectedRenewStartAt(slots[0]?.startAt ?? "");
    } catch (err) {
      setRenewModalError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal memuat pilihan paket dan jadwal privat."
      );
    } finally {
      setLoadingRenewOptions(false);
    }
  };

  const handleSubmitPrivateRenew = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!privateRenewTarget) return;
    if (!selectedRenewPkgId) {
      setRenewModalError("Pilih paket privat yang ingin diambil.");
      return;
    }
    if (!selectedRenewStartAt) {
      setRenewModalError("Pilih jadwal mulai untuk paket baru.");
      return;
    }
    setRenewingId(privateRenewTarget.id);
    setRenewModalError(null);
    try {
      const result = await apiClient.post<BookingResult>(
        `/enrollments/${privateRenewTarget.id}/renew`,
        {
          packageOptionId: selectedRenewPkgId,
          startAt: selectedRenewStartAt,
        }
      );
      setPrivateRenewTarget(null);
      if (result.invoice) {
        router.push(`/invoices/${result.invoice.id}`);
      } else {
        setFeedback("Perpanjangan privat berhasil dibuat.");
        loadEnrollments();
      }
    } catch (err) {
      setRenewModalError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal memperpanjang paket privat."
      );
    } finally {
      setRenewingId(null);
    }
  };

  const groupedRenewSlots = useMemo(() => {
    const map = new Map<string, PrivateSlot[]>();
    for (const slot of renewSlots) {
      const label = formatIndonesianDate(slot.startAt);
      const list = map.get(label) ?? [];
      list.push(slot);
      map.set(label, list);
    }
    return Array.from(map.entries());
  }, [renewSlots]);

  const handleCancel = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    setCancelError(null);
    setFeedback(null);
    try {
      await apiClient.post(`/enrollments/${cancelTarget.id}/cancel`, {
        ...(cancelReason.trim() ? { reason: cancelReason.trim() } : {}),
      });
      setFeedback(
        `Pendaftaran ${cancelTarget.program.title} untuk ${cancelTarget.child.fullName} berhasil dibatalkan.`
      );
      setCancelTarget(null);
      setCancelReason("");
      loadEnrollments();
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

  const openReviewModal = (enrollment: EnrollmentItem) => {
    setReviewTarget(enrollment);
    setRating(5);
    setComment("");
    setReviewError(null);
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewTarget) return;
    setSavingReview(true);
    setReviewError(null);
    setFeedback(null);
    try {
      await apiClient.post(`/providers/${reviewTarget.providerId}/reviews`, {
        rating,
        comment: comment.trim() || null,
      });
      setFeedback(
        `Terima kasih, ulasan Anda untuk ${reviewTarget.provider.name} telah tersimpan.`
      );
      setReviewTarget(null);
    } catch (err) {
      setReviewError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal menyimpan ulasan."
      );
    } finally {
      setSavingReview(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6 md:py-10">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h1 className="font-serif text-3xl font-semibold text-sumi">
            Pendaftaran Kelas
          </h1>
          <p className="text-sm text-sumi-muted">
            Pantau kuota pertemuan, lanjutkan dari sesi trial ke paket penuh,
            perpanjang jadwal, atau tulis ulasan penyedia les.
          </p>
        </div>
        <Link
          href="/explore"
          className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-terracotta px-5 text-sm font-semibold text-warm hover:bg-terracotta-dark"
        >
          Daftar Kelas Baru
        </Link>
      </div>

      {feedback ? (
        <p
          role="status"
          className="rounded-lg border border-matcha/30 bg-matcha-tint px-4 py-3 text-sm font-medium text-matcha-ink"
        >
          {feedback}
        </p>
      ) : null}

      {actionError ? (
        <p
          role="alert"
          className="rounded-lg border border-danger/30 bg-danger-tint px-4 py-3 text-sm font-medium text-danger"
        >
          {actionError}
        </p>
      ) : null}

      <div
        role="group"
        aria-label="Filter status pendaftaran"
        className="flex flex-wrap gap-2"
      >
        {STATUS_FILTERS.map((opt) => {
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

      {loading ? (
        <LoadingState label="Memuat daftar pendaftaran..." />
      ) : error ? (
        <ErrorState message={error} onRetry={loadEnrollments} />
      ) : enrollments.length === 0 ? (
        <EmptyState
          title="Belum ada pendaftaran kelas"
          description={
            statusFilter
              ? "Tidak ada pendaftaran dengan status yang dipilih."
              : "Jelajahi tempat les terdekat dan daftarkan sesi trial atau paket belajar untuk anak Anda."
          }
          action={
            <Link
              href="/explore"
              className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-terracotta px-5 text-sm font-semibold text-warm hover:bg-terracotta-dark"
            >
              Cari Tempat Les
            </Link>
          }
        />
      ) : (
        <ul className="space-y-4">
          {enrollments.map((item) => {
            const pct =
              item.totalSessions > 0
                ? Math.min(
                    100,
                    Math.round((item.consumedSessions / item.totalSessions) * 100)
                  )
                : 0;
            const isManualAwaitingVerification =
              item.invoice?.status === "AWAITING_VERIFICATION" &&
              item.invoice?.paymentMethod === "MANUAL_TRANSFER";
            const canCancel =
              item.status === "PENDING_PAYMENT" && !isManualAwaitingVerification;
            const canRenew =
              item.status === "ACTIVE" || item.status === "COMPLETED";

            return (
              <li key={item.id}>
                <Card className="space-y-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge
                          status={item.status}
                          domain="enrollment"
                        />
                        <Badge tone="sumi">
                          {PROGRAM_TYPE_LABELS[item.program.type]}
                        </Badge>
                        {item.isTrial ? (
                          <Badge tone="matcha">Sesi Trial</Badge>
                        ) : null}
                      </div>

                      <h2 className="font-serif text-xl font-semibold text-sumi">
                        {item.program.title}
                      </h2>

                      <p className="text-sm text-sumi-muted">
                        Anak:{" "}
                        <strong className="text-sumi">
                          {item.child.fullName}
                        </strong>{" "}
                        ({EDUCATION_LEVEL_LABELS[item.child.level]}), di{" "}
                        <Link
                          href={`/p/${item.provider.slug}`}
                          className="font-semibold text-terracotta-ink hover:underline"
                        >
                          {item.provider.name}
                        </Link>
                      </p>

                      <p className="text-xs text-sumi-stone">
                        Tutor: {item.program.tutor.displayName},{" "}
                        {item.program.subject.name}
                        {item.startAt
                          ? `, mulai ${formatIndonesianDate(item.startAt)}`
                          : ""}
                      </p>
                    </div>

                    <div className="sm:text-right">
                      <p className="text-xs text-sumi-stone">Biaya</p>
                      <p className="font-serif text-2xl font-bold text-sumi tabular-nums">
                        {formatIdr(item.price, { freeLabel: true })}
                      </p>
                    </div>
                  </div>

                  {/* Session quota progress bar */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-medium text-sumi-stone">
                      <span>Progres Pertemuan</span>
                      <span className="tabular-nums">
                        {item.consumedSessions} / {item.totalSessions} sesi
                      </span>
                    </div>
                    <div
                      role="progressbar"
                      aria-valuenow={item.consumedSessions}
                      aria-valuemin={0}
                      aria-valuemax={item.totalSessions}
                      aria-label={`Progres pertemuan ${item.program.title}`}
                      className="h-2.5 w-full overflow-hidden rounded-full bg-sand"
                    >
                      <div
                        className="h-full rounded-full bg-matcha transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  {isManualAwaitingVerification ? (
                    <p className="rounded-lg bg-amberink-tint px-3.5 py-2 text-xs text-amberink">
                      Bukti transfer manual sedang diverifikasi penyedia les,
                      sehingga pendaftaran belum dapat dibatalkan mandiri.
                    </p>
                  ) : null}

                  {item.cancelReason ? (
                    <p className="rounded-lg bg-sand/60 px-3.5 py-2 text-xs text-sumi-muted">
                      Alasan pembatalan: {item.cancelReason}
                    </p>
                  ) : null}

                  <div className="flex flex-wrap items-center gap-2.5 border-t border-sand-line pt-3">
                    {item.invoice ? (
                      <Link
                        href={`/invoices/${item.invoice.id}`}
                        className={`inline-flex min-h-[44px] items-center justify-center rounded-lg px-4 text-sm font-semibold ${
                          item.invoice.status === "UNPAID"
                            ? "bg-terracotta text-warm hover:bg-terracotta-dark"
                            : "border border-sand-border bg-warm text-sumi hover:bg-sand"
                        }`}
                      >
                        {item.invoice.status === "UNPAID"
                          ? "Bayar Tagihan"
                          : "Lihat Tagihan / Kwitansi"}
                      </Link>
                    ) : null}

                    {canRenew ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        loading={renewingId === item.id}
                        disabled={renewingId === item.id}
                        onClick={() =>
                          item.program.type === "GROUP"
                            ? handleRenewGroup(item)
                            : openPrivateRenewModal(item)
                        }
                      >
                        <RefreshCw className="h-4 w-4" aria-hidden="true" />
                        <span>
                          {item.isTrial
                            ? "Lanjut Paket Penuh"
                            : "Perpanjang Paket"}
                        </span>
                      </Button>
                    ) : null}

                    {canRenew ? (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => openReviewModal(item)}
                      >
                        <Star className="h-4 w-4" aria-hidden="true" />
                        <span>Tulis / Ubah Ulasan</span>
                      </Button>
                    ) : null}

                    {canCancel ? (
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
                        <span>Batalkan</span>
                      </Button>
                    ) : null}
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      {!loading && !error && meta && meta.total > meta.limit ? (
        <nav
          aria-label="Navigasi halaman pendaftaran"
          className="flex flex-wrap items-center justify-between gap-3 border-t border-sand-line pt-4"
        >
          <p className="text-xs text-sumi-stone">
            Halaman {meta.page} dari {Math.max(1, Math.ceil(meta.total / meta.limit))}{" "}
            ({meta.total} pendaftaran)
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

      {/* Private Renewal Modal */}
      <Modal
        open={privateRenewTarget !== null}
        onClose={() => setPrivateRenewTarget(null)}
        title={
          privateRenewTarget?.isTrial
            ? "Lanjut ke Paket Privat Penuh"
            : "Perpanjang Paket Privat"
        }
        description={
          privateRenewTarget
            ? `${privateRenewTarget.program.title} untuk ${privateRenewTarget.child.fullName}`
            : undefined
        }
        size="lg"
      >
        {privateRenewTarget ? (
          <form onSubmit={handleSubmitPrivateRenew} className="space-y-5">
            {loadingRenewOptions ? (
              <LoadingState label="Memuat pilihan paket dan slot..." />
            ) : (
              <>
                <div className="space-y-2.5">
                  <p className="text-sm font-semibold text-sumi">
                    1. Pilih Paket Privat
                  </p>
                  {renewPackages.length === 0 ? (
                    <p className="text-sm text-sumi-muted">
                      Belum ada pilihan paket aktif untuk program ini.
                    </p>
                  ) : (
                    <div className="grid gap-2 sm:grid-cols-3">
                      {renewPackages.map((opt) => {
                        const selected = opt.id === selectedRenewPkgId;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setSelectedRenewPkgId(opt.id)}
                            className={`rounded-lg border p-3 text-left transition-colors ${
                              selected
                                ? "border-sumi bg-sumi text-warm"
                                : "border-sand-border bg-warm text-sumi hover:bg-sand"
                            }`}
                          >
                            <p className="text-sm font-semibold">{opt.label}</p>
                            <p
                              className={`text-xs ${selected ? "text-warm/85" : "text-sumi-muted"}`}
                            >
                              {opt.sessionCount} sesi,{" "}
                              {formatIdr(opt.price, { freeLabel: true })}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="space-y-2.5">
                  <p className="text-sm font-semibold text-sumi">
                    2. Pilih Jadwal Mulai Paket Baru
                  </p>
                  {groupedRenewSlots.length === 0 ? (
                    <p className="text-sm text-sumi-muted">
                      Belum ada slot kosong dalam 28 hari ke depan.
                    </p>
                  ) : (
                    <div className="max-h-60 space-y-3 overflow-y-auto pr-1">
                      {groupedRenewSlots.map(([dateLabel, daySlots]) => (
                        <div key={dateLabel} className="space-y-1.5">
                          <p className="text-xs font-semibold text-sumi-stone">
                            {dateLabel}
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {daySlots.map((slot) => {
                              const selected =
                                selectedRenewStartAt === slot.startAt;
                              return (
                                <button
                                  key={slot.startAt}
                                  type="button"
                                  onClick={() =>
                                    setSelectedRenewStartAt(slot.startAt)
                                  }
                                  className={`min-h-[44px] rounded-lg border px-3 py-2 text-xs font-semibold ${
                                    selected
                                      ? "border-terracotta bg-terracotta text-warm"
                                      : "border-sand-border bg-warm text-sumi hover:bg-sand"
                                  }`}
                                >
                                  {formatSessionTimeRangeWib(
                                    slot.startAt,
                                    slot.endAt
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}

            {renewModalError ? (
              <p role="alert" className="text-sm font-medium text-danger">
                {renewModalError}
              </p>
            ) : null}

            <div className="flex justify-end gap-2.5">
              <Button
                variant="outline"
                onClick={() => setPrivateRenewTarget(null)}
              >
                Batal
              </Button>
              <Button
                type="submit"
                loading={renewingId === privateRenewTarget.id}
                disabled={loadingRenewOptions || renewPackages.length === 0}
              >
                Lanjut ke Pembayaran
              </Button>
            </div>
          </form>
        ) : null}
      </Modal>

      {/* Cancel confirmation modal */}
      <Modal
        open={cancelTarget !== null}
        onClose={() => setCancelTarget(null)}
        title="Batalkan Pendaftaran"
        size="sm"
      >
        {cancelTarget ? (
          <div className="space-y-4">
            <p className="text-sm text-sumi-muted">
              Anda yakin ingin membatalkan pendaftaran{" "}
              <strong className="text-sumi">
                {cancelTarget.program.title}
              </strong>{" "}
              untuk {cancelTarget.child.fullName}? Slot atau kursi yang
              diamankan akan dilepas kembali.
            </p>
            <Textarea
              label="Alasan pembatalan (opsional)"
              rows={3}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Contoh: Jadwal anak bentrok dengan kegiatan sekolah."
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
                variant="danger"
                loading={cancelling}
                disabled={cancelling}
                onClick={handleCancel}
              >
                Ya, Batalkan
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Review modal */}
      <Modal
        open={reviewTarget !== null}
        onClose={() => setReviewTarget(null)}
        title="Tulis / Ubah Ulasan"
        description={reviewTarget?.provider.name}
        size="md"
      >
        {reviewTarget ? (
          <form onSubmit={handleReviewSubmit} className="space-y-4">
            <p className="rounded-lg border border-sand-line bg-sand/60 px-3.5 py-2.5 text-xs leading-relaxed text-sumi-muted">
              Catatan: Anda dapat memberikan satu ulasan untuk setiap tempat
              les. Jika Anda pernah menulis ulasan sebelumnya, menyimpan
              formulir ini akan memperbarui dan mengganti rating serta komentar
              lama Anda.
            </p>
            <div className="space-y-2">
              <p className="text-sm font-semibold text-sumi">Penilaian Anda</p>
              <div
                role="radiogroup"
                aria-label="Rating bintang 1 sampai 5"
                className="flex flex-wrap gap-2"
              >
                {[1, 2, 3, 4, 5].map((value) => {
                  const active = rating === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setRating(value)}
                      className={`inline-flex min-h-[44px] min-w-[52px] items-center justify-center gap-1 rounded-lg border px-3 text-sm font-semibold transition-colors ${
                        active
                          ? "border-amberink bg-amberink-tint text-amberink"
                          : "border-sand-border bg-warm text-sumi hover:bg-sand"
                      }`}
                    >
                      <Star
                        className={`h-4 w-4 ${value <= rating ? "fill-amberink text-amberink" : "text-sumi-stone"}`}
                        aria-hidden="true"
                      />
                      <span>{value}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <Textarea
              label="Ulasan (opsional)"
              rows={4}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Bagikan pengalaman Anda mengenai metode mengajar, komunikasi tutor, atau perkembangan anak."
            />

            {reviewError ? (
              <p role="alert" className="text-sm font-medium text-danger">
                {reviewError}
              </p>
            ) : null}

            <div className="flex justify-end gap-2.5">
              <Button
                variant="outline"
                onClick={() => setReviewTarget(null)}
                disabled={savingReview}
              >
                Batal
              </Button>
              <Button type="submit" loading={savingReview} disabled={savingReview}>
                Simpan Ulasan
              </Button>
            </div>
          </form>
        ) : null}
      </Modal>
    </div>
  );
}

export default function ParentBookingsPage() {
  return (
    <AppShell mode="parent">
      <RoleGuard allowedRoles={["PARENT"]}>
        <ParentBookingsContent />
      </RoleGuard>
    </AppShell>
  );
}
