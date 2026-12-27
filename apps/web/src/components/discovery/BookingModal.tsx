"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, Plus, Users } from "lucide-react";
import {
  Badge,
  Button,
  Input,
  Modal,
  Select,
} from "@/components/ui";
import { ApiClientError, apiClient } from "@/lib/api-client";
import {
  EDUCATION_LEVEL_LABELS,
  PROGRAM_TYPE_LABELS,
  formatIdr,
  formatIndonesianDate,
  formatSessionTimeRangeWib,
  formatShortDateWib,
  getJakartaTodayKey,
} from "@/lib/labels";
import type {
  BookingResult,
  ChildItem,
  EducationLevel,
  PrivateSlot,
  PublicProgramItem,
  UpcomingGroupSession,
} from "@/lib/types";

const LEVEL_OPTIONS: Array<{ value: EducationLevel; label: string }> = [
  { value: "PAUD_TK", label: "PAUD / TK" },
  { value: "SD", label: "SD" },
  { value: "SMP", label: "SMP" },
  { value: "SMA", label: "SMA" },
  { value: "UMUM", label: "Umum" },
];

export interface BookingModalProps {
  open: boolean;
  onClose: () => void;
  providerName: string;
  program: PublicProgramItem | null;
}

export function BookingModal({
  open,
  onClose,
  providerName,
  program,
}: BookingModalProps) {
  const router = useRouter();
  const [children, setChildren] = useState<ChildItem[]>([]);
  const [loadingChildren, setLoadingChildren] = useState(false);
  const [selectedChildId, setSelectedChildId] = useState("");
  const [showAddChild, setShowAddChild] = useState(false);
  const [newChildName, setNewChildName] = useState("");
  const [newChildLevel, setNewChildLevel] = useState<EducationLevel>("SD");
  const [newChildSchool, setNewChildSchool] = useState("");
  const [addingChild, setAddingChild] = useState(false);
  const [addChildError, setAddChildError] = useState<string | null>(null);

  const [isTrial, setIsTrial] = useState(false);
  const [selectedPackageOptionId, setSelectedPackageOptionId] = useState("");

  const [groupSessions, setGroupSessions] = useState<UpcomingGroupSession[]>([]);
  const [selectedGroupSessionId, setSelectedGroupSessionId] = useState("");

  const [privateSlots, setPrivateSlots] = useState<PrivateSlot[]>([]);
  const [selectedPrivateStartAt, setSelectedPrivateStartAt] = useState("");
  const [slotDays, setSlotDays] = useState(14);

  const [loadingSchedule, setLoadingSchedule] = useState(false);
  const [scheduleError, setScheduleError] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const loadChildren = useCallback(async () => {
    setLoadingChildren(true);
    try {
      const data = await apiClient.get<ChildItem[]>("/children");
      setChildren(data);
      if (data.length > 0) {
        setSelectedChildId((prev) =>
          prev && data.some((c) => c.id === prev) ? prev : data[0].id
        );
        setShowAddChild(false);
      } else {
        setShowAddChild(true);
      }
    } catch {
      setSubmitError("Gagal memuat daftar profil anak.");
    } finally {
      setLoadingChildren(false);
    }
  }, []);

  const loadSchedule = useCallback(
    async (targetProgram: PublicProgramItem, days: number) => {
      setLoadingSchedule(true);
      setScheduleError(null);
      try {
        if (targetProgram.type === "GROUP") {
          const sessions = await apiClient.get<UpcomingGroupSession[]>(
            `/public/programs/${targetProgram.id}/sessions`
          );
          setGroupSessions(sessions);
          const firstAvailable = sessions.find((s) => s.remainingSeats > 0);
          setSelectedGroupSessionId(firstAvailable?.id ?? "");
        } else {
          const from = getJakartaTodayKey(0);
          const to = getJakartaTodayKey(days);
          const slots = await apiClient.get<PrivateSlot[]>(
            `/public/programs/${targetProgram.id}/private-slots`,
            { query: { from, to } }
          );
          setPrivateSlots(slots);
          setSelectedPrivateStartAt(slots[0]?.startAt ?? "");
        }
      } catch (err) {
        setScheduleError(
          err instanceof ApiClientError
            ? err.message
            : "Gagal memuat jadwal tersedia."
        );
      } finally {
        setLoadingSchedule(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!open || !program) return;
    setIsTrial(false);
    setSubmitError(null);
    setAddChildError(null);
    setScheduleError(null);
    setSlotDays(14);
    setNewChildLevel(program.level);
    setSelectedPackageOptionId(program.packageOptions[0]?.id ?? "");
    loadChildren();
    loadSchedule(program, 14);
  }, [open, program, loadChildren, loadSchedule]);

  const handleAddChild = async () => {
    if (newChildName.trim().length < 2) {
      setAddChildError("Nama lengkap anak minimal 2 karakter.");
      return;
    }
    setAddingChild(true);
    setAddChildError(null);
    try {
      const created = await apiClient.post<ChildItem>("/children", {
        fullName: newChildName.trim(),
        level: newChildLevel,
        ...(newChildSchool.trim() ? { schoolName: newChildSchool.trim() } : {}),
      });
      setChildren((prev) => [...prev, created]);
      setSelectedChildId(created.id);
      setNewChildName("");
      setNewChildSchool("");
      setShowAddChild(false);
    } catch (err) {
      setAddChildError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal menambahkan profil anak."
      );
    } finally {
      setAddingChild(false);
    }
  };

  const groupedPrivateSlots = useMemo(() => {
    const map = new Map<string, PrivateSlot[]>();
    for (const slot of privateSlots) {
      const key = formatIndonesianDate(slot.startAt);
      const list = map.get(key) ?? [];
      list.push(slot);
      map.set(key, list);
    }
    return Array.from(map.entries());
  }, [privateSlots]);

  const handleExtendSlots = () => {
    if (!program) return;
    const nextDays = 28;
    setSlotDays(nextDays);
    loadSchedule(program, nextDays);
  };

  const selectedPackage = program?.packageOptions.find(
    (opt) => opt.id === selectedPackageOptionId
  );

  const displayPrice = useMemo(() => {
    if (!program) return 0;
    if (isTrial) return program.trialPrice;
    if (program.type === "GROUP") return program.packagePrice;
    return selectedPackage?.price ?? 0;
  }, [program, isTrial, selectedPackage]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!program) return;
    setSubmitError(null);

    if (!selectedChildId) {
      setSubmitError("Pilih atau tambahkan profil anak terlebih dahulu.");
      return;
    }

    if (program.type === "GROUP") {
      if (!selectedGroupSessionId) {
        setSubmitError("Pilih sesi mulai yang masih memiliki kursi kosong.");
        return;
      }
      setSubmitting(true);
      try {
        const result = await apiClient.post<BookingResult>("/bookings/group", {
          childId: selectedChildId,
          programId: program.id,
          startSessionId: selectedGroupSessionId,
          isTrial,
        });
        onClose();
        if (result.invoice) {
          router.push(`/invoices/${result.invoice.id}`);
        } else {
          router.push("/parent?booked=trial");
        }
      } catch (err) {
        setSubmitError(
          err instanceof ApiClientError
            ? err.message
            : "Pendaftaran kelas gagal diproses."
        );
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // PRIVATE booking
    if (!isTrial && !selectedPackageOptionId) {
      setSubmitError("Pilih salah satu paket privat.");
      return;
    }
    if (!selectedPrivateStartAt) {
      setSubmitError("Pilih jadwal tanggal dan jam mulai sesi pertama.");
      return;
    }
    setSubmitting(true);
    try {
      const result = await apiClient.post<BookingResult>("/bookings/private", {
        childId: selectedChildId,
        programId: program.id,
        ...(isTrial ? {} : { packageOptionId: selectedPackageOptionId }),
        isTrial,
        startAt: selectedPrivateStartAt,
      });
      onClose();
      if (result.invoice) {
        router.push(`/invoices/${result.invoice.id}`);
      } else {
        router.push("/parent?booked=trial");
      }
    } catch (err) {
      setSubmitError(
        err instanceof ApiClientError
          ? err.message
          : "Pendaftaran kelas privat gagal diproses."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open && program !== null}
      onClose={onClose}
      title={program ? `Daftar: ${program.title}` : "Pendaftaran Program"}
      description={providerName}
      size="lg"
    >
      {program ? (
        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="flex flex-wrap items-center gap-2 rounded-lg bg-sand/60 p-3 text-xs text-sumi">
            <Badge tone="sumi">{PROGRAM_TYPE_LABELS[program.type]}</Badge>
            <Badge tone="neutral">{EDUCATION_LEVEL_LABELS[program.level]}</Badge>
            <span>Tutor: {program.tutor.displayName}</span>
            <span>{program.durationMinutes} menit/sesi</span>
          </div>

          {/* 1. Child selection */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-sumi">1. Pilih Anak</p>
              {children.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setShowAddChild((v) => !v)}
                  className="inline-flex min-h-[44px] items-center gap-1 rounded-md px-3 text-xs font-semibold text-terracotta-ink hover:bg-terracotta-tint"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  {showAddChild ? "Batal Tambah Anak" : "Tambah Anak Baru"}
                </button>
              ) : null}
            </div>

            {loadingChildren ? (
              <p className="text-sm text-sumi-muted">Memuat profil anak...</p>
            ) : children.length > 0 && !showAddChild ? (
              <Select
                label="Profil Anak"
                value={selectedChildId}
                onChange={(e) => setSelectedChildId(e.target.value)}
                options={children.map((child) => ({
                  value: child.id,
                  label: `${child.fullName} (${EDUCATION_LEVEL_LABELS[child.level]})`,
                }))}
              />
            ) : null}

            {showAddChild ? (
              <div className="space-y-3 rounded-xl border border-sand-line bg-washi p-4">
                <p className="text-xs font-semibold text-sumi-stone">
                  Tambah Profil Anak Baru
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input
                    label="Nama Lengkap Anak"
                    value={newChildName}
                    onChange={(e) => setNewChildName(e.target.value)}
                    placeholder="Contoh: Nadia Putri"
                  />
                  <Select
                    label="Jenjang"
                    value={newChildLevel}
                    onChange={(e) =>
                      setNewChildLevel(e.target.value as EducationLevel)
                    }
                    options={LEVEL_OPTIONS}
                  />
                </div>
                <Input
                  label="Asal Sekolah (opsional)"
                  value={newChildSchool}
                  onChange={(e) => setNewChildSchool(e.target.value)}
                  placeholder="Contoh: SDN 1 Depok"
                />
                {addChildError ? (
                  <p role="alert" className="text-xs font-medium text-danger">
                    {addChildError}
                  </p>
                ) : null}
                <div className="flex justify-end gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={addingChild}
                    disabled={addingChild}
                    onClick={handleAddChild}
                  >
                    Simpan Anak
                  </Button>
                </div>
              </div>
            ) : null}
          </div>

          {/* 2. Enrollment type & package */}
          <div className="space-y-3">
            <p className="text-sm font-semibold text-sumi">
              2. Pilih Jenis Pendaftaran
            </p>
            <div className="grid gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setIsTrial(false)}
                className={`rounded-xl border p-4 text-left transition-colors ${
                  !isTrial
                    ? "border-terracotta bg-terracotta-tint/60"
                    : "border-sand-border bg-warm hover:bg-sand/50"
                }`}
              >
                <p className="text-sm font-semibold text-sumi">
                  {program.type === "GROUP"
                    ? `Paket ${program.sessionsPerPackage} Sesi`
                    : "Paket Privat"}
                </p>
                <p className="mt-0.5 text-xs text-sumi-muted">
                  {program.type === "GROUP"
                    ? formatIdr(program.packagePrice, { freeLabel: true })
                    : "Pilih jumlah pertemuan di bawah"}
                </p>
              </button>

              {program.trialEnabled ? (
                <button
                  type="button"
                  onClick={() => setIsTrial(true)}
                  className={`rounded-xl border p-4 text-left transition-colors ${
                    isTrial
                      ? "border-matcha bg-matcha-tint"
                      : "border-sand-border bg-warm hover:bg-sand/50"
                  }`}
                >
                  <p className="text-sm font-semibold text-sumi">
                    Coba 1 Sesi Trial
                  </p>
                  <p className="mt-0.5 text-xs font-medium text-matcha-ink">
                    {formatIdr(program.trialPrice, { freeLabel: true })}
                  </p>
                </button>
              ) : null}
            </div>

            {program.type === "PRIVATE" && !isTrial ? (
              <div className="grid gap-2 sm:grid-cols-3">
                {program.packageOptions.map((option) => {
                  const selected = option.id === selectedPackageOptionId;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => setSelectedPackageOptionId(option.id)}
                      className={`rounded-lg border p-3 text-left transition-colors ${
                        selected
                          ? "border-sumi bg-sumi text-warm"
                          : "border-sand-border bg-warm text-sumi hover:bg-sand"
                      }`}
                    >
                      <p className="text-sm font-semibold">{option.label}</p>
                      <p
                        className={`text-xs ${selected ? "text-warm/85" : "text-sumi-muted"}`}
                      >
                        {option.sessionCount} sesi,{" "}
                        {formatIdr(option.price, { freeLabel: true })}
                      </p>
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>

          {/* 3. Schedule / slot picker */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-sumi">
                <CalendarClock className="h-4 w-4 text-sumi-stone" aria-hidden="true" />
                <span>
                  {program.type === "GROUP"
                    ? "3. Pilih Sesi Mulai"
                    : "3. Pilih Jadwal Sesi Pertama"}
                </span>
              </p>
              {program.type === "PRIVATE" && slotDays < 28 ? (
                <button
                  type="button"
                  onClick={handleExtendSlots}
                  className="inline-flex min-h-[44px] items-center rounded-md px-2 text-xs font-semibold text-terracotta-ink hover:underline"
                >
                  Lihat 28 hari ke depan
                </button>
              ) : null}
            </div>

            {loadingSchedule ? (
              <p className="text-sm text-sumi-muted">
                Memuat jadwal yang tersedia...
              </p>
            ) : scheduleError ? (
              <p role="alert" className="text-sm text-danger">
                {scheduleError}
              </p>
            ) : program.type === "GROUP" ? (
              groupSessions.length === 0 ? (
                <p className="rounded-lg bg-sand/60 p-3 text-sm text-sumi-muted">
                  Belum ada sesi kelas grup mendatang untuk program ini.
                </p>
              ) : (
                <ul className="grid max-h-60 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                  {groupSessions.map((session) => {
                    const isFull = session.remainingSeats < 1;
                    const selected = selectedGroupSessionId === session.id;
                    return (
                      <li key={session.id}>
                        <button
                          type="button"
                          disabled={isFull}
                          onClick={() => setSelectedGroupSessionId(session.id)}
                          className={`flex w-full min-h-[56px] items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-left text-xs transition-colors disabled:opacity-50 ${
                            selected
                              ? "border-terracotta bg-terracotta-tint/70"
                              : "border-sand-line bg-warm hover:bg-sand/50"
                          }`}
                        >
                          <div>
                            <p className="font-semibold text-sumi">
                              {formatShortDateWib(session.startAt)}
                            </p>
                            <p className="text-sumi-muted">
                              {formatSessionTimeRangeWib(
                                session.startAt,
                                session.endAt
                              )}
                            </p>
                          </div>
                          <Badge tone={isFull ? "danger" : "matcha"}>
                            <Users className="h-3 w-3" aria-hidden="true" />
                            <span>
                              {isFull
                                ? "Penuh"
                                : `Sisa ${session.remainingSeats}`}
                            </span>
                          </Badge>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )
            ) : groupedPrivateSlots.length === 0 ? (
              <p className="rounded-lg bg-sand/60 p-3 text-sm text-sumi-muted">
                Belum ada slot privat tersedia dalam {slotDays} hari ke depan.
              </p>
            ) : (
              <div className="max-h-64 space-y-3 overflow-y-auto pr-1">
                {groupedPrivateSlots.map(([dateLabel, daySlots]) => (
                  <div key={dateLabel} className="space-y-1.5">
                    <p className="text-xs font-semibold text-sumi-stone">
                      {dateLabel}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {daySlots.map((slot) => {
                        const selected =
                          selectedPrivateStartAt === slot.startAt;
                        return (
                          <button
                            key={slot.startAt}
                            type="button"
                            onClick={() =>
                              setSelectedPrivateStartAt(slot.startAt)
                            }
                            className={`min-h-[44px] rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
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

          {submitError ? (
            <p
              role="alert"
              className="rounded-lg border border-danger/30 bg-danger-tint px-4 py-3 text-sm font-medium text-danger"
            >
              {submitError}
            </p>
          ) : null}

          <div className="flex flex-col gap-3 border-t border-sand-line pt-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs text-sumi-stone">Total Biaya</p>
              <p className="font-serif text-2xl font-bold text-sumi tabular-nums">
                {formatIdr(displayPrice, { freeLabel: true })}
              </p>
            </div>
            <div className="flex flex-wrap justify-end gap-2.5">
              <Button variant="outline" onClick={onClose} disabled={submitting}>
                Batal
              </Button>
              <Button
                type="submit"
                variant="primary"
                loading={submitting}
                disabled={submitting || loadingChildren || loadingSchedule}
              >
                {isTrial && displayPrice === 0
                  ? "Aktifkan Trial Gratis"
                  : "Lanjut ke Pembayaran"}
              </Button>
            </div>
          </div>
        </form>
      ) : null}
    </Modal>
  );
}
