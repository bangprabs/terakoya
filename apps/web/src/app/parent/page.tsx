"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CalendarClock, CheckCircle2, Plus } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { RoleGuard } from "@/components/layout/RoleGuard";
import { AttendanceStats } from "@/components/monitoring/AttendanceStats";
import { ChildTimeline } from "@/components/monitoring/ChildTimeline";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  Modal,
  Select,
  StatusBadge,
  Textarea,
} from "@/components/ui";
import { ApiClientError, apiClient } from "@/lib/api-client";
import {
  EDUCATION_LEVEL_LABELS,
  PROGRAM_TYPE_LABELS,
  formatIndonesianDate,
  formatMonthLabelId,
  formatSessionTimeRangeWib,
  getJakartaTodayKey,
} from "@/lib/labels";
import type {
  ChildItem,
  ChildMonitoringResponse,
  MonitoringUpcomingSession,
  PrivateSlot,
} from "@/lib/types";

const TWELVE_HOURS_MS = 12 * 60 * 60 * 1000;

function ParentDashboardContent() {
  const searchParams = useSearchParams();
  const bookedTrial = searchParams.get("booked") === "trial";
  const initialChildIdParam = searchParams.get("childId") ?? "";

  const [children, setChildren] = useState<ChildItem[]>([]);
  const [loadingChildren, setLoadingChildren] = useState(true);
  const [childrenError, setChildrenError] = useState<string | null>(null);
  const [selectedChildId, setSelectedChildId] = useState("");

  const [programFilter, setProgramFilter] = useState("");
  const [monthFilter, setMonthFilter] = useState("");
  const [knownPrograms, setKnownPrograms] = useState<
    Array<{ id: string; title: string }>
  >([]);

  const [monitoring, setMonitoring] = useState<ChildMonitoringResponse | null>(
    null
  );
  const [loadingMonitoring, setLoadingMonitoring] = useState(false);
  const [monitoringError, setMonitoringError] = useState<string | null>(null);
  const [bannerMessage, setBannerMessage] = useState<string | null>(
    bookedTrial
      ? "Sesi trial gratis Anda berhasil diaktifkan. Jadwal belajar sudah tersedia di bawah ini."
      : null
  );

  // Reschedule modal
  const [rescheduleTarget, setRescheduleTarget] =
    useState<MonitoringUpcomingSession | null>(null);
  const [availableSlots, setAvailableSlots] = useState<PrivateSlot[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [selectedNewStartAt, setSelectedNewStartAt] = useState("");
  const [rescheduleReason, setRescheduleReason] = useState("");
  const [rescheduling, setRescheduling] = useState(false);
  const [rescheduleError, setRescheduleError] = useState<string | null>(null);

  const loadChildren = useCallback(async () => {
    setLoadingChildren(true);
    setChildrenError(null);
    try {
      const list = await apiClient.get<ChildItem[]>("/children");
      setChildren(list);
      if (list.length > 0) {
        setSelectedChildId((prev) => {
          if (prev && list.some((c) => c.id === prev)) return prev;
          if (
            initialChildIdParam &&
            list.some((c) => c.id === initialChildIdParam)
          ) {
            return initialChildIdParam;
          }
          return list[0].id;
        });
      }
    } catch (err) {
      setChildrenError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal memuat daftar profil anak."
      );
    } finally {
      setLoadingChildren(false);
    }
  }, [initialChildIdParam]);

  useEffect(() => {
    loadChildren();
  }, [loadChildren]);

  const monitoringReqSeqRef = useRef(0);
  const lastChildIdParamRef = useRef(initialChildIdParam);

  const loadMonitoring = useCallback(
    async (childId: string, programId: string, month: string) => {
      if (!childId) return;
      const reqSeq = ++monitoringReqSeqRef.current;
      setLoadingMonitoring(true);
      setMonitoringError(null);
      try {
        const data = await apiClient.get<ChildMonitoringResponse>(
          `/children/${encodeURIComponent(childId)}/monitoring`,
          {
            query: {
              ...(programId ? { programId } : {}),
              ...(month ? { month } : {}),
            },
          }
        );
        if (reqSeq !== monitoringReqSeqRef.current) return;
        setMonitoring(data);
        if (!programId && !month) {
          const map = new Map<string, string>();
          for (const enr of data.activeEnrollments) {
            map.set(enr.program.id, enr.program.title);
          }
          for (const item of data.timeline) {
            map.set(item.program.id, item.program.title);
          }
          for (const up of data.upcomingSessions) {
            map.set(up.program.id, up.program.title);
          }
          setKnownPrograms(
            Array.from(map.entries()).map(([id, title]) => ({ id, title }))
          );
        }
      } catch (err) {
        if (reqSeq !== monitoringReqSeqRef.current) return;
        setMonitoringError(
          err instanceof ApiClientError
            ? err.message
            : "Gagal memuat ringkasan belajar anak."
        );
      } finally {
        if (reqSeq === monitoringReqSeqRef.current) {
          setLoadingMonitoring(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    if (
      initialChildIdParam &&
      initialChildIdParam !== lastChildIdParamRef.current &&
      children.some((c) => c.id === initialChildIdParam)
    ) {
      lastChildIdParamRef.current = initialChildIdParam;
      setSelectedChildId(initialChildIdParam);
      setProgramFilter("");
      setMonthFilter("");
      setKnownPrograms([]);
      setMonitoring(null);
    }
  }, [initialChildIdParam, children]);

  useEffect(() => {
    if (selectedChildId) {
      loadMonitoring(selectedChildId, programFilter, monthFilter);
    }
  }, [selectedChildId, programFilter, monthFilter, loadMonitoring]);

  const handleSelectChild = (childId: string) => {
    if (childId === selectedChildId) return;
    setSelectedChildId(childId);
    setProgramFilter("");
    setMonthFilter("");
    setKnownPrograms([]);
    setMonitoring(null);
  };

  const openRescheduleModal = async (session: MonitoringUpcomingSession) => {
    setRescheduleTarget(session);
    setAvailableSlots([]);
    setSelectedNewStartAt("");
    setRescheduleReason("");
    setRescheduleError(null);
    setLoadingSlots(true);
    try {
      const slots = await apiClient.get<PrivateSlot[]>(
        `/public/programs/${session.program.id}/private-slots`,
        {
          query: {
            from: getJakartaTodayKey(0),
            to: getJakartaTodayKey(28),
          },
        }
      );
      setAvailableSlots(slots);
      setSelectedNewStartAt(slots[0]?.startAt ?? "");
    } catch (err) {
      setRescheduleError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal memuat slot pengganti yang tersedia."
      );
    } finally {
      setLoadingSlots(false);
    }
  };

  const groupedSlots = useMemo(() => {
    const map = new Map<string, PrivateSlot[]>();
    for (const slot of availableSlots) {
      const label = formatIndonesianDate(slot.startAt);
      const list = map.get(label) ?? [];
      list.push(slot);
      map.set(label, list);
    }
    return Array.from(map.entries());
  }, [availableSlots]);

  const handleRescheduleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rescheduleTarget) return;
    if (!selectedNewStartAt) {
      setRescheduleError("Pilih jadwal pengganti terlebih dahulu.");
      return;
    }
    setRescheduling(true);
    setRescheduleError(null);
    try {
      await apiClient.post(`/sessions/${rescheduleTarget.id}/reschedule`, {
        newStartAt: selectedNewStartAt,
        reason: rescheduleReason.trim() || null,
      });
      setBannerMessage(
        `Jadwal ${rescheduleTarget.program.title} berhasil diperbarui.`
      );
      setRescheduleTarget(null);
      loadMonitoring(selectedChildId, programFilter, monthFilter);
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

  const activeChild = children.find((c) => c.id === selectedChildId) ?? null;

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6 md:py-10">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h1 className="font-serif text-3xl font-semibold text-sumi">
            Pantauan Belajar Anak
          </h1>
          <p className="text-sm text-sumi-muted">
            Lihat jadwal mendatang, tingkat kehadiran, pemahaman materi, tugas
            rumah, dan catatan tutor di satu tempat.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            href="/parent/children"
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-sand-border bg-warm px-4 text-sm font-semibold text-sumi hover:bg-sand"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Kelola Anak</span>
          </Link>
          <Link
            href="/explore"
            className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-terracotta px-4 text-sm font-semibold text-warm hover:bg-terracotta-dark"
          >
            Cari Tempat Les
          </Link>
        </div>
      </div>

      {bannerMessage ? (
        <div
          role="status"
          className="flex items-start justify-between gap-3 rounded-xl border border-matcha/30 bg-matcha-tint px-4 py-3 text-sm font-medium text-matcha-ink"
        >
          <span className="inline-flex items-start gap-2">
            <CheckCircle2
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            <span>{bannerMessage}</span>
          </span>
          <button
            type="button"
            onClick={() => setBannerMessage(null)}
            className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-md px-2 text-xs font-semibold underline underline-offset-2"
          >
            Tutup
          </button>
        </div>
      ) : null}

      {loadingChildren ? (
        <LoadingState label="Memuat data anak..." />
      ) : childrenError ? (
        <ErrorState message={childrenError} onRetry={loadChildren} />
      ) : children.length === 0 ? (
        <EmptyState
          title="Belum ada profil anak terdaftar"
          description="Tambahkan profil anak terlebih dahulu, lalu cari tempat les di sekitar Anda untuk mulai memantau perkembangan belajarnya."
          action={
            <div className="flex flex-wrap justify-center gap-3">
              <Link
                href="/parent/children"
                className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-terracotta px-5 text-sm font-semibold text-warm hover:bg-terracotta-dark"
              >
                Tambah Profil Anak
              </Link>
              <Link
                href="/explore"
                className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-sand-border bg-warm px-5 text-sm font-semibold text-sumi hover:bg-sand"
              >
                Lihat Daftar Tempat Les
              </Link>
            </div>
          }
        />
      ) : (
        <>
          {/* Child switcher */}
          <div
            role="tablist"
            aria-label="Pilih anak untuk dipantau"
            className="flex flex-wrap gap-2"
          >
            {children.map((child) => {
              const selected = child.id === selectedChildId;
              return (
                <button
                  key={child.id}
                  role="tab"
                  type="button"
                  aria-selected={selected}
                  onClick={() => handleSelectChild(child.id)}
                  className={`min-h-[44px] rounded-lg border px-4 py-2 text-sm font-semibold transition-colors ${
                    selected
                      ? "border-sumi bg-sumi text-warm"
                      : "border-sand-border bg-warm text-sumi hover:bg-sand"
                  }`}
                >
                  <span>{child.fullName}</span>
                  <span
                    className={`ml-2 text-xs font-normal ${selected ? "text-warm/80" : "text-sumi-stone"}`}
                  >
                    {EDUCATION_LEVEL_LABELS[child.level]}
                  </span>
                </button>
              );
            })}
          </div>

          {loadingMonitoring ? (
            <LoadingState
              label={`Memuat pantauan belajar ${activeChild?.fullName ?? "anak"}...`}
            />
          ) : monitoringError ? (
            <ErrorState
              message={monitoringError}
              onRetry={() =>
                loadMonitoring(selectedChildId, programFilter, monthFilter)
              }
            />
          ) : monitoring ? (
            <div className="space-y-8">
              {monitoring.activeEnrollments.length === 0 &&
              monitoring.timeline.length === 0 &&
              !programFilter &&
              !monthFilter ? (
                <EmptyState
                  title={`${monitoring.child.fullName} belum memiliki kelas aktif`}
                  description="Daftarkan sesi trial atau paket belajar untuk mulai melihat jadwal, kehadiran, dan laporan dari tutor."
                  action={
                    <Link
                      href="/explore"
                      className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-terracotta px-5 text-sm font-semibold text-warm hover:bg-terracotta-dark"
                    >
                      Cari Program Les
                    </Link>
                  }
                />
              ) : (
                <>
                  <AttendanceStats stats={monitoring.stats} />

                  {/* Upcoming sessions */}
                  <section className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="font-serif text-2xl font-semibold text-sumi">
                        Jadwal Mendatang
                      </h2>
                      <Link
                        href="/parent/bookings"
                        className="inline-flex min-h-[44px] items-center rounded-md px-1 text-sm font-semibold text-terracotta-ink hover:underline"
                      >
                        Lihat semua pendaftaran
                      </Link>
                    </div>

                    {monitoring.upcomingSessions.length === 0 ? (
                      <EmptyState
                        title="Tidak ada jadwal mendatang"
                        description="Belum ada pertemuan terjadwal untuk anak ini pada filter yang dipilih."
                      />
                    ) : (
                      <ul className="space-y-3">
                        {monitoring.upcomingSessions.map((session) => {
                          const canReschedule =
                            session.program.type === "PRIVATE" &&
                            new Date(session.startAt).getTime() - Date.now() >=
                              TWELVE_HOURS_MS;
                          const isPrivateTooClose =
                            session.program.type === "PRIVATE" && !canReschedule;

                          return (
                            <li key={session.id}>
                              <Card className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                                <div className="space-y-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <StatusBadge
                                      status={session.status}
                                      domain="session"
                                    />
                                    <Badge tone="neutral">
                                      {PROGRAM_TYPE_LABELS[session.program.type]}
                                    </Badge>
                                    {session.isTrial ? (
                                      <Badge tone="matcha">Trial</Badge>
                                    ) : null}
                                  </div>
                                  <h3 className="font-serif text-lg font-semibold text-sumi">
                                    {session.program.title}
                                  </h3>
                                  <p className="inline-flex flex-wrap items-center gap-2 text-sm text-sumi-muted">
                                    <CalendarClock
                                      className="h-4 w-4 shrink-0 text-sumi-stone"
                                      aria-hidden="true"
                                    />
                                    <span>
                                      {formatIndonesianDate(session.startAt)},{" "}
                                      {formatSessionTimeRangeWib(
                                        session.startAt,
                                        session.endAt
                                      )}
                                    </span>
                                  </p>
                                  <p className="text-xs text-sumi-stone">
                                    {session.program.provider.name}, tutor{" "}
                                    {session.tutor.displayName}
                                  </p>
                                  {isPrivateTooClose ? (
                                    <p className="pt-1 text-xs text-amberink">
                                      Jadwal ulang mandiri hanya tersedia
                                      maksimal 12 jam sebelum sesi dimulai.
                                    </p>
                                  ) : null}
                                </div>

                                {canReschedule ? (
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => openRescheduleModal(session)}
                                  >
                                    Jadwalkan Ulang
                                  </Button>
                                ) : null}
                              </Card>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </section>

                  {/* Timeline filters & reports */}
                  <section className="space-y-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                      <div className="space-y-1">
                        <h2 className="font-serif text-2xl font-semibold text-sumi">
                          Riwayat Laporan Belajar
                        </h2>
                        <p className="text-sm text-sumi-muted">
                          {monthFilter
                            ? `Menampilkan laporan bulan ${formatMonthLabelId(monthFilter)}.`
                            : "Semua catatan pertemuan dan perkembangan dari tutor."}
                        </p>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <Select
                          label="Filter Program"
                          value={programFilter}
                          onChange={(e) => setProgramFilter(e.target.value)}
                          options={[
                            { value: "", label: "Semua Program" },
                            ...knownPrograms.map((p) => ({
                              value: p.id,
                              label: p.title,
                            })),
                          ]}
                        />
                        <Input
                          label="Filter Bulan"
                          type="month"
                          value={monthFilter}
                          onChange={(e) => setMonthFilter(e.target.value)}
                        />
                      </div>
                    </div>

                    {programFilter || monthFilter ? (
                      <div>
                        <button
                          type="button"
                          onClick={() => {
                            setProgramFilter("");
                            setMonthFilter("");
                          }}
                          className="inline-flex min-h-[44px] items-center rounded-md px-2 text-xs font-semibold text-terracotta-ink hover:underline"
                        >
                          Reset filter laporan
                        </button>
                      </div>
                    ) : null}

                    <ChildTimeline items={monitoring.timeline} />
                  </section>
                </>
              )}
            </div>
          ) : null}
        </>
      )}

      {/* H-12h private reschedule modal */}
      <Modal
        open={rescheduleTarget !== null}
        onClose={() => setRescheduleTarget(null)}
        title="Jadwalkan Ulang Sesi Privat"
        description={
          rescheduleTarget
            ? `${rescheduleTarget.program.title} (semula ${formatIndonesianDate(rescheduleTarget.startAt)}, ${formatSessionTimeRangeWib(rescheduleTarget.startAt, rescheduleTarget.endAt)})`
            : undefined
        }
        size="lg"
      >
        {rescheduleTarget ? (
          <form onSubmit={handleRescheduleSubmit} className="space-y-4">
            {loadingSlots ? (
              <LoadingState label="Mencari slot pengganti yang kosong..." />
            ) : groupedSlots.length === 0 ? (
              <p className="rounded-lg bg-sand/60 p-4 text-sm text-sumi-muted">
                Belum ada slot pengganti yang kosong dalam 28 hari ke depan.
                Silakan hubungi penyedia les untuk penyesuaian khusus.
              </p>
            ) : (
              <div className="space-y-2">
                <p className="text-sm font-semibold text-sumi">
                  Pilih Slot Baru
                </p>
                <div className="max-h-64 space-y-3 overflow-y-auto pr-1">
                  {groupedSlots.map(([dateLabel, daySlots]) => (
                    <div key={dateLabel} className="space-y-1.5">
                      <p className="text-xs font-semibold text-sumi-stone">
                        {dateLabel}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {daySlots.map((slot) => {
                          const selected = selectedNewStartAt === slot.startAt;
                          return (
                            <button
                              key={slot.startAt}
                              type="button"
                              onClick={() =>
                                setSelectedNewStartAt(slot.startAt)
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
              </div>
            )}

            <Textarea
              label="Alasan perubahan jadwal (opsional)"
              rows={3}
              value={rescheduleReason}
              onChange={(e) => setRescheduleReason(e.target.value)}
              placeholder="Contoh: Ada kegiatan keluarga pada sore hari."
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
              <Button
                type="submit"
                loading={rescheduling}
                disabled={rescheduling || loadingSlots || groupedSlots.length === 0}
              >
                Simpan Jadwal Baru
              </Button>
            </div>
          </form>
        ) : null}
      </Modal>
    </div>
  );
}

export default function ParentPortalPage() {
  return (
    <AppShell mode="parent">
      <RoleGuard allowedRoles={["PARENT"]}>
        <Suspense
          fallback={
            <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6">
              <LoadingState label="Memuat portal orang tua..." />
            </div>
          }
        >
          <ParentDashboardContent />
        </Suspense>
      </RoleGuard>
    </AppShell>
  );
}
