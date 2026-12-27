"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CalendarOff, Plus, Save, Trash2 } from "lucide-react";
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  Select,
} from "@/components/ui";
import { ApiClientError, apiClient } from "@/lib/api-client";
import {
  DAY_NAMES_ID,
  formatIndonesianDate,
  formatMinutesToTimeInput,
  parseTimeInputToMinutes,
} from "@/lib/labels";
import type { TutorAvailabilitySlot, TutorBlackoutDate } from "@/lib/types";

interface AvailabilityDraft {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  isActive: boolean;
}

export interface AvailabilityEditorProps {
  tutorId: string;
  tutorName: string;
}

export function AvailabilityEditor({
  tutorId,
  tutorName,
}: AvailabilityEditorProps) {
  const [slots, setSlots] = useState<AvailabilityDraft[]>([]);
  const [blackouts, setBlackouts] = useState<TutorBlackoutDate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [savingSlots, setSavingSlots] = useState(false);
  const [slotFeedback, setSlotFeedback] = useState<string | null>(null);
  const [slotError, setSlotError] = useState<string | null>(null);

  const [blackoutDate, setBlackoutDate] = useState("");
  const [blackoutReason, setBlackoutReason] = useState("");
  const [addingBlackout, setAddingBlackout] = useState(false);
  const [deletingBlackoutId, setDeletingBlackoutId] = useState<string | null>(
    null
  );
  const [blackoutError, setBlackoutError] = useState<string | null>(null);

  const loadSchedule = useCallback(async () => {
    setLoading(true);
    setError(null);
    setSlotFeedback(null);
    setSlotError(null);
    setBlackoutError(null);
    try {
      const [avail, blks] = await Promise.all([
        apiClient.get<TutorAvailabilitySlot[]>(
          `/tutors/${tutorId}/availability`
        ),
        apiClient.get<TutorBlackoutDate[]>(`/tutors/${tutorId}/blackouts`),
      ]);
      setSlots(
        avail.map((s) => ({
          dayOfWeek: s.dayOfWeek,
          startTime: formatMinutesToTimeInput(s.startMinute),
          endTime: formatMinutesToTimeInput(s.endMinute),
          isActive: s.isActive,
        }))
      );
      setBlackouts(blks);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal memuat ketersediaan jadwal tutor."
      );
    } finally {
      setLoading(false);
    }
  }, [tutorId]);

  useEffect(() => {
    loadSchedule();
  }, [loadSchedule]);

  const handleAddSlot = () => {
    setSlotFeedback(null);
    setSlots((prev) => [
      ...prev,
      { dayOfWeek: 1, startTime: "15:00", endTime: "19:00", isActive: true },
    ]);
  };

  const handleUpdateSlot = (
    index: number,
    patch: Partial<AvailabilityDraft>
  ) => {
    setSlotFeedback(null);
    setSlots((prev) =>
      prev.map((s, idx) => (idx === index ? { ...s, ...patch } : s))
    );
  };

  const handleRemoveSlot = (index: number) => {
    setSlotFeedback(null);
    setSlots((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSaveSlots = async (e: React.FormEvent) => {
    e.preventDefault();
    setSlotError(null);
    setSlotFeedback(null);

    const payloadSlots: Array<{
      dayOfWeek: number;
      startMinute: number;
      endMinute: number;
      isActive: boolean;
    }> = [];

    for (const slot of slots) {
      const startMinute = parseTimeInputToMinutes(slot.startTime);
      const endMinute = parseTimeInputToMinutes(slot.endTime);
      if (startMinute === null || endMinute === null || startMinute >= endMinute) {
        setSlotError("Jam selesai harus setelah jam mulai pada setiap slot.");
        return;
      }
      payloadSlots.push({
        dayOfWeek: slot.dayOfWeek,
        startMinute,
        endMinute,
        isActive: slot.isActive,
      });
    }

    setSavingSlots(true);
    try {
      const saved = await apiClient.put<TutorAvailabilitySlot[]>(
        `/tutors/${tutorId}/availability`,
        { slots: payloadSlots }
      );
      setSlots(
        saved.map((s) => ({
          dayOfWeek: s.dayOfWeek,
          startTime: formatMinutesToTimeInput(s.startMinute),
          endTime: formatMinutesToTimeInput(s.endMinute),
          isActive: s.isActive,
        }))
      );
      setSlotFeedback(`Ketersediaan mingguan ${tutorName} berhasil disimpan.`);
    } catch (err) {
      setSlotError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal menyimpan ketersediaan mingguan."
      );
    } finally {
      setSavingSlots(false);
    }
  };

  const handleAddBlackout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!blackoutDate) {
      setBlackoutError("Pilih tanggal libur terlebih dahulu.");
      return;
    }
    setAddingBlackout(true);
    setBlackoutError(null);
    try {
      const created = await apiClient.post<TutorBlackoutDate>(
        `/tutors/${tutorId}/blackouts`,
        {
          date: blackoutDate,
          reason: blackoutReason.trim() || null,
        }
      );
      setBlackouts((prev) =>
        [...prev, created].sort((a, b) => a.date.localeCompare(b.date))
      );
      setBlackoutDate("");
      setBlackoutReason("");
    } catch (err) {
      setBlackoutError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal menambahkan tanggal libur."
      );
    } finally {
      setAddingBlackout(false);
    }
  };

  const handleDeleteBlackout = async (blackoutId: string) => {
    setDeletingBlackoutId(blackoutId);
    setBlackoutError(null);
    try {
      await apiClient.del(`/tutors/${tutorId}/blackouts/${blackoutId}`);
      setBlackouts((prev) => prev.filter((b) => b.id !== blackoutId));
    } catch (err) {
      setBlackoutError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal menghapus tanggal libur."
      );
    } finally {
      setDeletingBlackoutId(null);
    }
  };

  if (loading) {
    return <LoadingState label={`Memuat jadwal ${tutorName}...`} />;
  }

  if (error) {
    return <ErrorState message={error} onRetry={loadSchedule} />;
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1.35fr_1fr]">
      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-0.5">
            <h3 className="font-serif text-lg font-semibold text-sumi">
              Jam Ketersediaan Mingguan
            </h3>
            <p className="text-xs text-sumi-muted">
              Digunakan untuk membuka pilihan jadwal les privat bagi{" "}
              <strong className="text-sumi">{tutorName}</strong> (WIB).
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={handleAddSlot}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Tambah Slot
          </Button>
        </div>

        <form onSubmit={handleSaveSlots} className="space-y-3">
          {slots.length === 0 ? (
            <EmptyState
              title="Belum ada jam mengajar"
              description="Tambahkan minimal satu hari dan rentang jam agar slot les privat dapat dipesan."
              className="py-8"
            />
          ) : (
            <div className="space-y-2.5">
              {slots.map((slot, idx) => (
                <div
                  key={`avail-${idx}`}
                  className="grid gap-2.5 rounded-lg border border-sand-line bg-sand/30 p-3 sm:grid-cols-[1.1fr_0.9fr_0.9fr_auto_auto] sm:items-end"
                >
                  <Select
                    label="Hari"
                    value={String(slot.dayOfWeek)}
                    onChange={(e) =>
                      handleUpdateSlot(idx, {
                        dayOfWeek: Number(e.target.value),
                      })
                    }
                    options={DAY_NAMES_ID.map((name, dIdx) => ({
                      value: String(dIdx),
                      label: name,
                    }))}
                  />
                  <Input
                    label="Mulai"
                    type="time"
                    value={slot.startTime}
                    onChange={(e) =>
                      handleUpdateSlot(idx, { startTime: e.target.value })
                    }
                    required
                  />
                  <Input
                    label="Selesai"
                    type="time"
                    value={slot.endTime}
                    onChange={(e) =>
                      handleUpdateSlot(idx, { endTime: e.target.value })
                    }
                    required
                  />
                  <label className="flex min-h-[44px] items-center gap-2 rounded-lg px-1 text-xs font-semibold text-sumi">
                    <input
                      type="checkbox"
                      checked={slot.isActive}
                      onChange={(e) =>
                        handleUpdateSlot(idx, { isActive: e.target.checked })
                      }
                      className="h-4 w-4 rounded border-sand-border text-terracotta"
                    />
                    Aktif
                  </label>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Hapus slot ${DAY_NAMES_ID[slot.dayOfWeek]} ${slot.startTime}`}
                    className="text-danger hover:bg-danger-tint"
                    onClick={() => handleRemoveSlot(idx)}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              ))}
            </div>
          )}

          {slotError ? (
            <p role="alert" className="text-sm font-medium text-danger">
              {slotError}
            </p>
          ) : null}
          {slotFeedback ? (
            <p
              role="status"
              className="rounded-lg border border-matcha/30 bg-matcha-tint px-3.5 py-2.5 text-sm font-medium text-matcha-ink"
            >
              {slotFeedback}
            </p>
          ) : null}

          <div className="flex justify-end pt-1">
            <Button type="submit" loading={savingSlots} disabled={savingSlots}>
              <Save className="h-4 w-4" aria-hidden="true" />
              Simpan Ketersediaan
            </Button>
          </div>
        </form>
      </Card>

      <Card className="space-y-4">
        <div className="space-y-0.5">
          <h3 className="flex items-center gap-2 font-serif text-lg font-semibold text-sumi">
            <CalendarOff className="h-5 w-5 text-terracotta-ink" aria-hidden="true" />
            Tanggal Libur (Blackout)
          </h3>
          <p className="text-xs text-sumi-muted">
            Pada tanggal ini, sistem tidak akan menampilkan slot les privat baru.
          </p>
        </div>

        <form onSubmit={handleAddBlackout} className="space-y-3 border-b border-sand-line pb-4">
          <Input
            label="Tanggal Libur"
            type="date"
            value={blackoutDate}
            onChange={(e) => setBlackoutDate(e.target.value)}
            required
          />
          <Input
            label="Keterangan (opsional)"
            value={blackoutReason}
            onChange={(e) => setBlackoutReason(e.target.value)}
            placeholder="Contoh: Libur keluarga atau acara kampus"
          />
          {blackoutError ? (
            <p role="alert" className="text-xs font-medium text-danger">
              {blackoutError}
            </p>
          ) : null}
          <Button
            type="submit"
            variant="secondary"
            size="sm"
            loading={addingBlackout}
            disabled={addingBlackout}
            className="w-full"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Tambah Tanggal Libur
          </Button>
        </form>

        {blackouts.length === 0 ? (
          <p className="py-4 text-center text-sm text-sumi-muted">
            Belum ada tanggal libur yang ditambahkan.
          </p>
        ) : (
          <ul className="space-y-2">
            {blackouts.map((blk) => (
              <li
                key={blk.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-sand-line bg-sand/30 px-3 py-2.5"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-sumi">
                    {formatIndonesianDate(blk.date)}
                  </p>
                  {blk.reason ? (
                    <p className="truncate text-xs text-sumi-muted">
                      {blk.reason}
                    </p>
                  ) : null}
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Hapus libur ${formatIndonesianDate(blk.date)}`}
                  className="text-danger hover:bg-danger-tint"
                  loading={deletingBlackoutId === blk.id}
                  disabled={deletingBlackoutId === blk.id}
                  onClick={() => handleDeleteBlackout(blk.id)}
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
