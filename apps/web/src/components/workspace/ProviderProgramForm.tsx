"use client";

import React, { useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { EDUCATION_LEVELS } from "@terakoya/shared";
import { Button, Input, Select, Textarea } from "@/components/ui";
import {
  DAY_NAMES_ID,
  EDUCATION_LEVEL_LABELS,
  formatMinutesToTimeInput,
  parseTimeInputToMinutes,
} from "@/lib/labels";
import type {
  EducationLevel,
  ProgramType,
  ProviderProgramItem,
  ProviderTutorItem,
  SubjectItem,
} from "@/lib/types";

export interface ProgramScheduleRuleDraft {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
}

export interface ProgramPackageOptionDraft {
  id?: string;
  label: string;
  sessionCount: string;
  price: string;
}

export interface ProgramSubmitPayload {
  tutorId: string;
  subjectId: string;
  title: string;
  description: string | null;
  syllabus: string | null;
  level: EducationLevel;
  type?: ProgramType;
  maxStudents?: number;
  durationMinutes: number;
  packagePrice?: number;
  sessionsPerPackage?: number;
  trialEnabled: boolean;
  trialPrice: number;
  isActive: boolean;
  scheduleRules?: Array<{
    dayOfWeek: number;
    startMinute: number;
    endMinute: number;
  }>;
  packageOptions?: Array<{
    id?: string;
    label: string;
    sessionCount: number;
    price: number;
    isActive: boolean;
  }>;
}

const PRIVATE_PRESETS = [
  { sessionCount: 1, label: "1x Pertemuan", defaultPrice: "120000" },
  { sessionCount: 4, label: "4x Pertemuan", defaultPrice: "450000" },
  { sessionCount: 8, label: "8x Pertemuan", defaultPrice: "850000" },
] as const;

export interface ProviderProgramFormProps {
  initialProgram?: ProviderProgramItem | null;
  tutors: ProviderTutorItem[];
  subjects: SubjectItem[];
  onSubmit: (payload: ProgramSubmitPayload) => Promise<void>;
  onCancel: () => void;
  isSubmitting?: boolean;
  error?: string | null;
}

export function ProviderProgramForm({
  initialProgram = null,
  tutors,
  subjects,
  onSubmit,
  onCancel,
  isSubmitting = false,
  error = null,
}: ProviderProgramFormProps) {
  const isEditing = Boolean(initialProgram);
  const activeTutors = useMemo(
    () => tutors.filter((t) => t.isActive || t.id === initialProgram?.tutorId),
    [tutors, initialProgram]
  );
  const activeSubjects = useMemo(
    () =>
      subjects.filter((s) => s.isActive || s.id === initialProgram?.subjectId),
    [subjects, initialProgram]
  );

  const [type, setType] = useState<ProgramType>(initialProgram?.type ?? "GROUP");
  const [title, setTitle] = useState(initialProgram?.title ?? "");
  const [tutorId, setTutorId] = useState(
    initialProgram?.tutorId ?? activeTutors[0]?.id ?? ""
  );
  const [subjectId, setSubjectId] = useState(
    initialProgram?.subjectId ?? activeSubjects[0]?.id ?? ""
  );
  const [level, setLevel] = useState<EducationLevel>(
    initialProgram?.level ?? "SD"
  );
  const [description, setDescription] = useState(
    initialProgram?.description ?? ""
  );
  const [syllabus, setSyllabus] = useState(initialProgram?.syllabus ?? "");
  const [durationMinutes, setDurationMinutes] = useState(
    String(initialProgram?.durationMinutes ?? 60)
  );
  const [trialEnabled, setTrialEnabled] = useState(
    initialProgram?.trialEnabled ?? false
  );
  const [trialPrice, setTrialPrice] = useState(
    String(initialProgram?.trialPrice ?? 0)
  );
  const [isActive, setIsActive] = useState(initialProgram?.isActive ?? true);

  // GROUP fields
  const [maxStudents, setMaxStudents] = useState(
    String(initialProgram?.maxStudents ?? 8)
  );
  const [sessionsPerPackage, setSessionsPerPackage] = useState(
    String(initialProgram?.sessionsPerPackage ?? 8)
  );
  const [packagePrice, setPackagePrice] = useState(
    String(initialProgram?.packagePrice ?? "")
  );
  const [scheduleRules, setScheduleRules] = useState<ProgramScheduleRuleDraft[]>(
    () => {
      if (initialProgram?.scheduleRules?.length) {
        return initialProgram.scheduleRules.map((r) => ({
          dayOfWeek: r.dayOfWeek,
          startTime: formatMinutesToTimeInput(r.startMinute),
          endTime: formatMinutesToTimeInput(r.endMinute),
        }));
      }
      return [{ dayOfWeek: 1, startTime: "16:00", endTime: "17:30" }];
    }
  );

  // PRIVATE fields
  const [packageOptions, setPackageOptions] = useState<
    ProgramPackageOptionDraft[]
  >(() => {
    const existingActive = initialProgram?.packageOptions?.filter(
      (opt) => opt.isActive
    );
    if (existingActive?.length) {
      return existingActive.map((opt) => ({
        id: opt.id,
        label: opt.label,
        sessionCount: String(opt.sessionCount),
        price: String(opt.price),
      }));
    }
    return [
      {
        label: "4x Pertemuan",
        sessionCount: "4",
        price: "450000",
      },
    ];
  });

  const [validationError, setValidationError] = useState<string | null>(null);

  const addScheduleRule = () => {
    setScheduleRules((prev) => [
      ...prev,
      { dayOfWeek: 3, startTime: "16:00", endTime: "17:30" },
    ]);
  };

  const updateScheduleRule = (
    index: number,
    patch: Partial<ProgramScheduleRuleDraft>
  ) => {
    setScheduleRules((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item))
    );
  };

  const removeScheduleRule = (index: number) => {
    setScheduleRules((prev) => prev.filter((_, idx) => idx !== index));
  };

  const addPresetPackage = (preset: (typeof PRIVATE_PRESETS)[number]) => {
    setPackageOptions((prev) => {
      if (prev.some((opt) => Number(opt.sessionCount) === preset.sessionCount)) {
        return prev;
      }
      return [
        ...prev,
        {
          label: preset.label,
          sessionCount: String(preset.sessionCount),
          price: preset.defaultPrice,
        },
      ];
    });
  };

  const addCustomPackage = () => {
    setPackageOptions((prev) => [
      ...prev,
      { label: "Paket Kustom", sessionCount: "12", price: "1200000" },
    ]);
  };

  const updatePackageOption = (
    index: number,
    patch: Partial<ProgramPackageOptionDraft>
  ) => {
    setPackageOptions((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item))
    );
  };

  const removePackageOption = (index: number) => {
    setPackageOptions((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    if (title.trim().length < 2) {
      setValidationError("Nama program minimal 2 karakter.");
      return;
    }
    if (!tutorId) {
      setValidationError("Pilih tutor pengajar untuk program ini.");
      return;
    }
    if (!subjectId) {
      setValidationError("Pilih mata pelajaran untuk program ini.");
      return;
    }

    const durationNum = Math.round(Number(durationMinutes));
    if (!Number.isFinite(durationNum) || durationNum < 15 || durationNum > 360) {
      setValidationError("Durasi sesi harus antara 15 sampai 360 menit.");
      return;
    }

    const trialPriceNum = trialEnabled ? Math.max(0, Math.round(Number(trialPrice) || 0)) : 0;

    if (type === "GROUP") {
      const maxStudentsNum = Math.round(Number(maxStudents));
      const sessionsNum = Math.round(Number(sessionsPerPackage));
      const priceNum = Math.round(Number(packagePrice));

      if (!Number.isFinite(maxStudentsNum) || maxStudentsNum < 1) {
        setValidationError("Kapasitas maksimal minimal 1 murid.");
        return;
      }
      if (!Number.isFinite(sessionsNum) || sessionsNum < 1) {
        setValidationError("Jumlah sesi per paket minimal 1 pertemuan.");
        return;
      }
      if (packagePrice.trim() === "" || !Number.isFinite(priceNum) || priceNum < 0) {
        setValidationError("Harga paket grup wajib diisi dengan benar.");
        return;
      }
      if (scheduleRules.length === 0) {
        setValidationError("Program grup wajib memiliki minimal 1 jadwal mingguan.");
        return;
      }

      const parsedRules: Array<{
        dayOfWeek: number;
        startMinute: number;
        endMinute: number;
      }> = [];
      for (const rule of scheduleRules) {
        const startMinute = parseTimeInputToMinutes(rule.startTime);
        const endMinute = parseTimeInputToMinutes(rule.endTime);
        if (startMinute === null || endMinute === null || startMinute >= endMinute) {
          setValidationError("Periksa jam mulai dan jam selesai jadwal mingguan.");
          return;
        }
        parsedRules.push({
          dayOfWeek: rule.dayOfWeek,
          startMinute,
          endMinute,
        });
      }

      const payload: ProgramSubmitPayload = {
        tutorId,
        subjectId,
        title: title.trim(),
        description: description.trim() || null,
        syllabus: syllabus.trim() || null,
        level,
        ...(isEditing ? {} : { type: "GROUP" as const }),
        maxStudents: maxStudentsNum,
        durationMinutes: durationNum,
        packagePrice: priceNum,
        sessionsPerPackage: sessionsNum,
        trialEnabled,
        trialPrice: trialPriceNum,
        isActive,
        scheduleRules: parsedRules,
      };
      await onSubmit(payload);
      return;
    }

    // PRIVATE
    if (packageOptions.length === 0) {
      setValidationError("Program privat wajib memiliki minimal 1 pilihan paket.");
      return;
    }
    const parsedOptions: Array<{
      id?: string;
      label: string;
      sessionCount: number;
      price: number;
      isActive: boolean;
    }> = [];
    for (const opt of packageOptions) {
      const sessionCountNum = Math.round(Number(opt.sessionCount));
      const priceNum = Math.round(Number(opt.price));
      if (!opt.label.trim()) {
        setValidationError("Label setiap pilihan paket wajib diisi.");
        return;
      }
      if (!Number.isFinite(sessionCountNum) || sessionCountNum < 1) {
        setValidationError("Jumlah sesi paket harus minimal 1.");
        return;
      }
      if (opt.price.trim() === "" || !Number.isFinite(priceNum) || priceNum < 0) {
        setValidationError("Harga setiap pilihan paket wajib diisi dengan benar.");
        return;
      }
      parsedOptions.push({
        ...(opt.id ? { id: opt.id } : {}),
        label: opt.label.trim(),
        sessionCount: sessionCountNum,
        price: priceNum,
        isActive: true,
      });
    }

    const payload: ProgramSubmitPayload = {
      tutorId,
      subjectId,
      title: title.trim(),
      description: description.trim() || null,
      syllabus: syllabus.trim() || null,
      level,
      ...(isEditing ? {} : { type: "PRIVATE" as const }),
      durationMinutes: durationNum,
      trialEnabled,
      trialPrice: trialPriceNum,
      isActive,
      packageOptions: parsedOptions,
    };
    await onSubmit(payload);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {/* Program type toggle */}
      <div className="space-y-2">
        <p className="text-sm font-semibold text-sumi">Tipe Program</p>
        {isEditing ? (
          <p className="rounded-lg border border-sand-line bg-sand/50 px-3.5 py-2.5 text-sm font-medium text-sumi">
            {type === "GROUP" ? "Kelas Grup" : "Privat 1-on-1"} (tipe program
            tidak dapat diubah setelah dibuat)
          </p>
        ) : (
          <div
            role="group"
            aria-label="Pilih tipe program"
            className="grid grid-cols-2 gap-2"
          >
            <button
              type="button"
              aria-pressed={type === "GROUP"}
              onClick={() => setType("GROUP")}
              className={`min-h-[44px] rounded-lg border px-4 py-2.5 text-sm font-semibold transition-colors ${
                type === "GROUP"
                  ? "border-sumi bg-sumi text-warm"
                  : "border-sand-border bg-warm text-sumi hover:bg-sand"
              }`}
            >
              Kelas Grup
            </button>
            <button
              type="button"
              aria-pressed={type === "PRIVATE"}
              onClick={() => setType("PRIVATE")}
              className={`min-h-[44px] rounded-lg border px-4 py-2.5 text-sm font-semibold transition-colors ${
                type === "PRIVATE"
                  ? "border-sumi bg-sumi text-warm"
                  : "border-sand-border bg-warm text-sumi hover:bg-sand"
              }`}
            >
              Privat 1-on-1
            </button>
          </div>
        )}
      </div>

      <Input
        label="Nama Program"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder={
          type === "GROUP"
            ? "Contoh: Matematika Ceria Kelas 5"
            : "Contoh: Privat Bahasa Inggris SD"
        }
        required
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <Select
          label="Mata Pelajaran"
          value={subjectId}
          onChange={(e) => setSubjectId(e.target.value)}
          options={activeSubjects.map((s) => ({ value: s.id, label: s.name }))}
          required
        />
        <Select
          label="Jenjang"
          value={level}
          onChange={(e) => setLevel(e.target.value as EducationLevel)}
          options={EDUCATION_LEVELS.map((lvl) => ({
            value: lvl,
            label: EDUCATION_LEVEL_LABELS[lvl],
          }))}
          required
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Select
          label="Tutor Pengajar"
          value={tutorId}
          onChange={(e) => setTutorId(e.target.value)}
          options={activeTutors.map((t) => ({
            value: t.id,
            label: t.isOwnerTutor ? `${t.displayName} (Pemilik)` : t.displayName,
          }))}
          required
        />
        <Input
          label="Durasi per Sesi (menit)"
          type="number"
          min={15}
          max={360}
          value={durationMinutes}
          onChange={(e) => setDurationMinutes(e.target.value)}
          required
        />
      </div>

      <Textarea
        label="Deskripsi Program (opsional)"
        rows={3}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        placeholder="Jelaskan pendekatan belajar dan target siswa untuk orang tua."
      />

      <Textarea
        label="Silabus Singkat (opsional)"
        rows={3}
        value={syllabus}
        onChange={(e) => setSyllabus(e.target.value)}
        placeholder="Topik utama yang akan dipelajari selama paket berlangsung."
      />

      {type === "GROUP" ? (
        <div className="space-y-4 rounded-xl border border-sand-line bg-sand/35 p-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Input
              label="Kapasitas Maksimal"
              type="number"
              min={1}
              max={200}
              value={maxStudents}
              onChange={(e) => setMaxStudents(e.target.value)}
              required
            />
            <Input
              label="Jumlah Sesi per Paket"
              type="number"
              min={1}
              max={100}
              value={sessionsPerPackage}
              onChange={(e) => setSessionsPerPackage(e.target.value)}
              required
            />
            <Input
              label="Harga Paket (Rp)"
              type="number"
              min={0}
              value={packagePrice}
              onChange={(e) => setPackagePrice(e.target.value)}
              placeholder="350000"
              required
            />
          </div>

          <div className="space-y-3 border-t border-sand-line pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-sumi">
                Jadwal Mingguan (WIB)
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={addScheduleRule}
                disabled={scheduleRules.length >= 7}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Tambah Hari
              </Button>
            </div>

            {scheduleRules.map((rule, idx) => (
              <div
                key={`rule-${idx}`}
                className="grid gap-2.5 rounded-lg border border-sand-line bg-warm p-3 sm:grid-cols-[1.2fr_1fr_1fr_auto] sm:items-end"
              >
                <Select
                  label={`Hari #${idx + 1}`}
                  value={String(rule.dayOfWeek)}
                  onChange={(e) =>
                    updateScheduleRule(idx, {
                      dayOfWeek: Number(e.target.value),
                    })
                  }
                  options={DAY_NAMES_ID.map((name, dayIdx) => ({
                    value: String(dayIdx),
                    label: name,
                  }))}
                />
                <Input
                  label="Jam Mulai"
                  type="time"
                  value={rule.startTime}
                  onChange={(e) =>
                    updateScheduleRule(idx, { startTime: e.target.value })
                  }
                  required
                />
                <Input
                  label="Jam Selesai"
                  type="time"
                  value={rule.endTime}
                  onChange={(e) =>
                    updateScheduleRule(idx, { endTime: e.target.value })
                  }
                  required
                />
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Hapus jadwal ${DAY_NAMES_ID[rule.dayOfWeek]}`}
                  className="text-danger hover:bg-danger-tint"
                  disabled={scheduleRules.length <= 1}
                  onClick={() => removeScheduleRule(idx)}
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-4 rounded-xl border border-sand-line bg-sand/35 p-4">
          <div className="space-y-2">
            <p className="text-sm font-semibold text-sumi">
              Pilihan Paket Privat
            </p>
            <p className="text-xs text-sumi-muted">
              Tambahkan paket pertemuan yang dapat dipilih orang tua. Jadwal sesi
              privat mengikuti ketersediaan tutor.
            </p>
            <div className="flex flex-wrap gap-2">
              {PRIVATE_PRESETS.map((preset) => {
                const exists = packageOptions.some(
                  (o) => Number(o.sessionCount) === preset.sessionCount
                );
                return (
                  <Button
                    key={preset.sessionCount}
                    variant={exists ? "secondary" : "outline"}
                    size="sm"
                    disabled={exists}
                    onClick={() => addPresetPackage(preset)}
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Tambah Paket {preset.sessionCount}x
                  </Button>
                );
              })}
              <Button variant="outline" size="sm" onClick={addCustomPackage}>
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Paket Kustom
              </Button>
            </div>
          </div>

          <div className="space-y-3">
            {packageOptions.map((opt, idx) => (
              <div
                key={opt.id ?? `pkg-${idx}`}
                className="grid gap-2.5 rounded-lg border border-sand-line bg-warm p-3 sm:grid-cols-[1.3fr_0.7fr_1fr_auto] sm:items-end"
              >
                <Input
                  label="Label Paket"
                  value={opt.label}
                  onChange={(e) =>
                    updatePackageOption(idx, { label: e.target.value })
                  }
                  placeholder="4x Pertemuan"
                  required
                />
                <Input
                  label="Jumlah Sesi"
                  type="number"
                  min={1}
                  max={100}
                  value={opt.sessionCount}
                  onChange={(e) =>
                    updatePackageOption(idx, { sessionCount: e.target.value })
                  }
                  required
                />
                <Input
                  label={`Harga Paket ${opt.label || `#${idx + 1}`}`}
                  type="number"
                  min={0}
                  value={opt.price}
                  onChange={(e) =>
                    updatePackageOption(idx, { price: e.target.value })
                  }
                  required
                />
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Hapus paket ${opt.label}`}
                  className="text-danger hover:bg-danger-tint"
                  disabled={packageOptions.length <= 1}
                  onClick={() => removePackageOption(idx)}
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Trial & Active settings */}
      <div className="grid gap-4 rounded-xl border border-sand-line bg-warm p-4 sm:grid-cols-2">
        <div className="space-y-3">
          <label className="flex min-h-[44px] items-center gap-3 text-sm font-semibold text-sumi">
            <input
              type="checkbox"
              checked={trialEnabled}
              onChange={(e) => setTrialEnabled(e.target.checked)}
              className="h-5 w-5 rounded border-sand-border text-terracotta focus:ring-terracotta"
            />
            <span>Aktifkan sesi coba (trial)</span>
          </label>
          {trialEnabled ? (
            <Input
              label="Biaya Sesi Trial (Rp, isi 0 jika gratis)"
              type="number"
              min={0}
              value={trialPrice}
              onChange={(e) => setTrialPrice(e.target.value)}
            />
          ) : null}
        </div>

        <label className="flex min-h-[44px] items-center gap-3 self-start text-sm font-semibold text-sumi">
          <input
            type="checkbox"
            checked={isActive}
            onChange={(e) => setIsActive(e.target.checked)}
            className="h-5 w-5 rounded border-sand-border text-terracotta focus:ring-terracotta"
          />
          <span>Program aktif dan tampil di profil publik</span>
        </label>
      </div>

      {validationError || error ? (
        <p
          role="alert"
          className="rounded-lg border border-danger/30 bg-danger-tint px-4 py-3 text-sm font-medium text-danger"
        >
          {validationError || error}
        </p>
      ) : null}

      <div className="flex flex-wrap justify-end gap-2.5 border-t border-sand-line pt-4">
        <Button variant="outline" onClick={onCancel} disabled={isSubmitting}>
          Batal
        </Button>
        <Button type="submit" loading={isSubmitting} disabled={isSubmitting}>
          Simpan Program
        </Button>
      </div>
    </form>
  );
}
