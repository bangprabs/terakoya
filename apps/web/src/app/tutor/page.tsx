"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  XCircle,
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { RoleGuard } from "@/components/layout/RoleGuard";
import { SessionReportModal } from "@/components/monitoring/SessionReportModal";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  Modal,
  StatusBadge,
  Textarea,
} from "@/components/ui";
import { AvailabilityEditor } from "@/components/workspace/AvailabilityEditor";
import { ApiClientError, apiClient } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import {
  EDUCATION_LEVEL_LABELS,
  PROGRAM_TYPE_LABELS,
  formatIndonesianDate,
  formatSessionTimeRangeWib,
  getJakartaTodayKey,
  isoToWibDatetimeLocal,
  wibDatetimeLocalToIso,
} from "@/lib/labels";
import type {
  CancelSessionResult,
  RescheduleSessionResult,
  RescheduleWarning,
  SubmitSessionReportPayload,
  TutorSessionItem,
} from "@/lib/types";

type DateRangeFilter = "today" | "week" | "all";
type SessionScope = "mine" | "provider";

function TutorWorkspaceContent() {
  const { user, tutorSummary } = useAuth();
  const isOwner = user?.role === "PROVIDER_OWNER";

  const [scope, setScope] = useState<SessionScope>("mine");
  const [dateRange, setDateRange] = useState<DateRangeFilter>("week");
  const [sessions, setSessions] = useState<TutorSessionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [rescheduleWarnings, setRescheduleWarnings] = useState<
    RescheduleWarning[]
  >([]);

  // Report modal
  const [reportSession, setReportSession] = useState<TutorSessionItem | null>(
    null
  );
  const [submittingReport, setSubmittingReport] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);

  // Cancel modal
  const [cancelTarget, setCancelTarget] = useState<TutorSessionItem | null>(
    null
  );
  const [cancelReason, setCancelReason] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  // Reschedule modal
  const [rescheduleTarget, setRescheduleTarget] =
    useState<TutorSessionItem | null>(null);
  const [newStartLocal, setNewStartLocal] = useState("");
  const [rescheduleReason, setRescheduleReason] = useState("");
  const [rescheduling, setRescheduling] = useState(false);
  const [rescheduleError, setRescheduleError] = useState<string | null>(null);

  // Collapsible availability
  const [showAvailability, setShowAvailability] = useState(false);

  const loadSessions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const query: Record<string, string | undefined> = {};
      if (isOwner && scope === "provider") {
        query.scope = "provider";
      } else {
        query.scope = "mine";
      }
      if (dateRange === "today") {
        const today = getJakartaTodayKey(0);
        query.from = today;
        query.to = today;
      } else if (dateRange === "week") {
        query.from = getJakartaTodayKey(0);
        query.to = getJakartaTodayKey(6);
      }

      const data = await apiClient.get<TutorSessionItem[]>("/tutor/sessions", {
        query,
      });
      setSessions(data);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal memuat jadwal mengajar."
      );
    } finally {
      setLoading(false);
    }
  }, [isOwner, scope, dateRange]);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  const handleSubmitReport = async (payload: SubmitSessionReportPayload) => {
    if (!reportSession) return;
    setSubmittingReport(true);
    setReportError(null);
    setFeedback(null);
    try {
      await apiClient.post(`/sessions/${reportSession.id}/report`, payload);
      setFeedback(
        `Laporan sesi "${reportSession.program.title}" berhasil disimpan.`
      );
      setReportSession(null);
      await loadSessions();
    } catch (err) {
      setReportError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal menyimpan laporan sesi."
      );
    } finally {
      setSubmittingReport(false);
    }
  };

  const handleCancelSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelTarget) return;
    if (!cancelReason.trim()) {
      setCancelError("Alasan pembatalan wajib diisi.");
      return;
    }
    setCancelling(true);
    setCancelError(null);
    setFeedback(null);
    setRescheduleWarnings([]);
    try {
      const result = await apiClient.post<CancelSessionResult>(
        `/sessions/${cancelTarget.id}/cancel`,
        { reason: cancelReason.trim() }
      );
      setFeedback(
        result.makeupRequired
          ? `Sesi privat dibatalkan (${result.notifiedParentCount} orang tua diberi notifikasi). Kuota murid tetap utuh untuk sesi pengganti.`
          : `Sesi kelas grup dibatalkan (${result.notifiedParentCount} orang tua diberi notifikasi). Kuota murid tidak berkurang.`
      );
      setCancelTarget(null);
      setCancelReason("");
      await loadSessions();
    } catch (err) {
      setCancelError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal membatalkan sesi."
      );
    } finally {
      setCancelling(false);
    }
  };

  const openRescheduleModal = (session: TutorSessionItem) => {
    setRescheduleTarget(session);
    setNewStartLocal(isoToWibDatetimeLocal(session.startAt));
    setRescheduleReason("");
    setRescheduleError(null);
  };

  const handleRescheduleSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rescheduleTarget) return;
    const iso = wibDatetimeLocalToIso(newStartLocal);
    if (!iso) {
      setRescheduleError("Pilih tanggal dan jam baru yang valid (WIB).");
      return;
    }
    setRescheduling(true);
    setRescheduleError(null);
    setFeedback(null);
    setRescheduleWarnings([]);
    try {
      const result = await apiClient.post<RescheduleSessionResult>(
        `/sessions/${rescheduleTarget.id}/reschedule`,
        {
          newStartAt: iso,
          reason: rescheduleReason.trim() || null,
        }
      );
      setFeedback(
        `Sesi "${rescheduleTarget.program.title}" berhasil dijadwalkan ulang.`
      );
      setRescheduleWarnings(result.warnings ?? []);
      setRescheduleTarget(null);
      await loadSessions();
    } catch (err) {
      setRescheduleError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal menjadwalkan ulang sesi."
      );
    } finally {
      setRescheduling(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6 md:py-10">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          {isOwner ? (
            <Link
              href="/provider"
              className="inline-flex min-h-[44px] items-center gap-1.5 text-xs font-semibold text-terracotta-ink hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Kembali ke Dashboard Penyedia
            </Link>
          ) : null}
          <h1 className="font-serif text-3xl font-semibold text-sumi">
            Jadwal Mengajar
          </h1>
          <p className="text-sm text-sumi-muted">
            Catat kehadiran, skor pemahaman, PR, dan catatan orang tua langsung
            setelah kelas selesai.
          </p>
        </div>

        {isOwner ? (
          <div
            role="group"
            aria-label="Cakupan jadwal"
            className="flex flex-wrap gap-2"
          >
            <button
              type="button"
              aria-pressed={scope === "mine"}
              onClick={() => setScope("mine")}
              className={`min-h-[44px] rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors ${
                scope === "mine"
                  ? "border-sumi bg-sumi text-warm"
                  : "border-sand-border bg-warm text-sumi hover:bg-sand"
              }`}
            >
              Jadwal Saya
            </button>
            <button
              type="button"
              aria-pressed={scope === "provider"}
              onClick={() => setScope("provider")}
              className={`min-h-[44px] rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors ${
                scope === "provider"
                  ? "border-sumi bg-sumi text-warm"
                  : "border-sand-border bg-warm text-sumi hover:bg-sand"
              }`}
            >
              Semua Sesi Tempat Les
            </button>
          </div>
        ) : null}
      </div>

      {/* Date filter pills */}
      <div
        role="group"
        aria-label="Filter rentang waktu jadwal"
        className="flex flex-wrap gap-2"
      >
        {(
          [
            { key: "today", label: "Hari Ini" },
            { key: "week", label: "Minggu Ini" },
            { key: "all", label: "Semua" },
          ] as const
        ).map((item) => (
          <button
            key={item.key}
            type="button"
            aria-pressed={dateRange === item.key}
            onClick={() => setDateRange(item.key)}
            className={`min-h-[44px] rounded-lg border px-4 py-2 text-sm font-semibold transition-colors ${
              dateRange === item.key
                ? "border-terracotta bg-terracotta text-warm"
                : "border-sand-border bg-warm text-sumi hover:bg-sand"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {feedback ? (
        <p
          role="status"
          className="rounded-lg border border-matcha/30 bg-matcha-tint px-4 py-3 text-sm font-medium text-matcha-ink"
        >
          {feedback}
        </p>
      ) : null}

      {rescheduleWarnings.length > 0 ? (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-amberink/30 bg-amberink-tint p-4 text-sm text-amberink"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <div className="space-y-1.5">
            <p className="font-semibold">
              Peringatan Bentrok Jadwal Murid (Non-Blokir)
            </p>
            <p className="text-xs leading-relaxed">
              Jadwal ulang berhasil disimpan, namun murid berikut memiliki
              bentrok jadwal dan otomatis dicatat Izin tanpa memotong kuota:
            </p>
            <ul className="list-disc space-y-1 pl-5 text-xs">
              {rescheduleWarnings.map((w) => (
                <li key={w.childId}>
                  <strong>{w.childName}</strong>: {w.reason}
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}

      {loading ? (
        <LoadingState label="Memuat jadwal sesi..." />
      ) : error ? (
        <ErrorState message={error} onRetry={loadSessions} />
      ) : sessions.length === 0 ? (
        <EmptyState
          title="Belum ada sesi pada rentang ini"
          description={
            dateRange === "today"
              ? "Tidak ada jadwal mengajar hari ini. Coba lihat tab Minggu Ini atau Semua."
              : "Sesi kelas grup atau privat yang terjadwal akan tampil otomatis di sini."
          }
          action={
            dateRange !== "all" ? (
              <Button variant="outline" size="sm" onClick={() => setDateRange("all")}>
                Tampilkan Semua Sesi
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ul className="space-y-4">
          {sessions.map((session) => {
            const canEditReport = session.status !== "CANCELLED";
            const canRescheduleOrCancel =
              session.status === "SCHEDULED" || session.status === "RESCHEDULED";

            return (
              <li key={session.id}>
                <Card className="space-y-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge
                          status={session.status}
                          domain="session"
                        />
                        <Badge tone="sumi">
                          {PROGRAM_TYPE_LABELS[session.program.type]}
                        </Badge>
                        <Badge tone="neutral">
                          {EDUCATION_LEVEL_LABELS[session.program.level]}
                        </Badge>
                      </div>

                      <h2 className="font-serif text-xl font-semibold text-sumi">
                        {session.program.title}
                      </h2>

                      <p className="text-sm font-medium text-sumi">
                        {formatIndonesianDate(session.startAt)},{" "}
                        {formatSessionTimeRangeWib(
                          session.startAt,
                          session.endAt
                        )}
                      </p>

                      <p className="text-xs text-sumi-muted">
                        {session.program.subject.name}, pengajar{" "}
                        <strong className="text-sumi">
                          {session.tutor.displayName}
                        </strong>
                        , {session.roster.length} murid terdaftar
                      </p>
                    </div>
                  </div>

                  {session.topicSummary ? (
                    <p className="rounded-lg bg-sand/50 px-3.5 py-2.5 text-xs text-sumi">
                      <strong>Materi:</strong> {session.topicSummary}
                    </p>
                  ) : null}

                  {session.cancelReason ? (
                    <p className="rounded-lg bg-danger-tint px-3.5 py-2.5 text-xs text-danger">
                      Alasan pembatalan: {session.cancelReason}
                    </p>
                  ) : null}

                  {session.rescheduleReason ? (
                    <p className="rounded-lg bg-amberink-tint px-3.5 py-2.5 text-xs text-amberink">
                      Catatan jadwal ulang: {session.rescheduleReason}
                    </p>
                  ) : null}

                  {session.roster.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {session.roster.map((student) => (
                        <Badge key={student.childId} tone="neutral">
                          {student.childName}
                          {student.report ? ` (${student.report.attendance === "PRESENT" ? "Hadir" : student.report.attendance === "LATE" ? "Terlambat" : student.report.attendance === "EXCUSED" ? "Izin" : "Alpha"})` : ""}
                        </Badge>
                      ))}
                    </div>
                  ) : null}

                  <div className="flex flex-wrap gap-2.5 border-t border-sand-line pt-3">
                    {canEditReport ? (
                      <Button
                        size="sm"
                        onClick={() => {
                          setReportError(null);
                          setReportSession(session);
                        }}
                      >
                        <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
                        {session.status === "COMPLETED"
                          ? "Edit Laporan"
                          : "Isi Laporan"}
                      </Button>
                    ) : null}

                    {canRescheduleOrCancel ? (
                      <>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => openRescheduleModal(session)}
                        >
                          <CalendarClock className="h-4 w-4" aria-hidden="true" />
                          Jadwal Ulang
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-danger hover:bg-danger-tint"
                          onClick={() => {
                            setCancelTarget(session);
                            setCancelReason("");
                            setCancelError(null);
                          }}
                        >
                          <XCircle className="h-4 w-4" aria-hidden="true" />
                          Batalkan Sesi
                        </Button>
                      </>
                    ) : null}
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      {/* Collapsible availability editor when allowed */}
      {tutorSummary?.canManageAvailability ? (
        <section className="space-y-4 border-t border-sand-line pt-6">
          <button
            type="button"
            aria-expanded={showAvailability}
            onClick={() => setShowAvailability((v) => !v)}
            className="flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl border border-sand-line bg-warm px-5 py-3 text-left transition-colors hover:bg-sand/50"
          >
            <div>
              <h2 className="font-serif text-lg font-semibold text-sumi">
                Ketersediaan & Tanggal Libur Saya
              </h2>
              <p className="text-xs text-sumi-muted">
                Atur jam kosong mingguan dan tanggal libur untuk sesi privat.
              </p>
            </div>
            {showAvailability ? (
              <ChevronUp className="h-5 w-5 shrink-0 text-sumi" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-5 w-5 shrink-0 text-sumi" aria-hidden="true" />
            )}
          </button>

          {showAvailability ? (
            <AvailabilityEditor
              tutorId={tutorSummary.id}
              tutorName={tutorSummary.displayName}
            />
          ) : null}
        </section>
      ) : null}

      {/* Session Report Modal */}
      <SessionReportModal
        open={reportSession !== null}
        onClose={() => setReportSession(null)}
        session={reportSession}
        onSubmit={handleSubmitReport}
        isSubmitting={submittingReport}
        error={reportError}
      />

      {/* Cancel Session Modal */}
      <Modal
        open={cancelTarget !== null}
        onClose={() => setCancelTarget(null)}
        title="Batalkan Sesi Kelas"
        description={
          cancelTarget
            ? `${cancelTarget.program.title}, ${formatIndonesianDate(cancelTarget.startAt)}`
            : undefined
        }
        size="sm"
      >
        <form onSubmit={handleCancelSession} className="space-y-4">
          <p className="text-sm text-sumi-muted">
            Orang tua yang terdaftar akan menerima notifikasi pembatalan. Kuota
            sesi murid tidak akan berkurang.
          </p>
          <Textarea
            label="Alasan Pembatalan (wajib)"
            rows={3}
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="Contoh: Tutor berhalangan hadir karena sakit."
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
              Ya, Batalkan Sesi
            </Button>
          </div>
        </form>
      </Modal>

      {/* Reschedule Session Modal */}
      <Modal
        open={rescheduleTarget !== null}
        onClose={() => setRescheduleTarget(null)}
        title="Jadwalkan Ulang Sesi"
        description={
          rescheduleTarget ? rescheduleTarget.program.title : undefined
        }
        size="sm"
      >
        <form onSubmit={handleRescheduleSession} className="space-y-4">
          <Input
            label="Tanggal & Jam Baru (WIB)"
            type="datetime-local"
            value={newStartLocal}
            onChange={(e) => setNewStartLocal(e.target.value)}
            required
          />
          <Textarea
            label="Alasan / Catatan (opsional)"
            rows={2}
            value={rescheduleReason}
            onChange={(e) => setRescheduleReason(e.target.value)}
            placeholder="Contoh: Penyesuaian jadwal ujian sekolah."
          />
          {rescheduleError ? (
            <p role="alert" className="text-sm font-medium text-danger">
              {rescheduleError}
            </p>
          ) : null}
          <div className="flex justify-end gap-2.5">
            <Button
              variant="outline"
              onClick={() => setRescheduleTarget(null)}
              disabled={rescheduling}
            >
              Batal
            </Button>
            <Button type="submit" loading={rescheduling} disabled={rescheduling}>
              Simpan Jadwal Baru
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export default function TutorWorkspacePage() {
  return (
    <AppShell mode="tutor">
      <RoleGuard allowedRoles={["TUTOR", "PROVIDER_OWNER"]}>
        <TutorWorkspaceContent />
      </RoleGuard>
    </AppShell>
  );
}
