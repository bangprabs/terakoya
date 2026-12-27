"use client";

import React, { useEffect, useState } from "react";
import { ATTENDANCE_STATUSES } from "@terakoya/shared";
import { Badge, Button, Input, Modal, Textarea } from "@/components/ui";
import {
  ATTENDANCE_STATUS_LABELS,
  EDUCATION_LEVEL_LABELS,
  formatIndonesianDate,
  formatSessionTimeRangeWib,
} from "@/lib/labels";
import type {
  AttendanceStatus,
  SubmitSessionReportPayload,
  TutorSessionItem,
} from "@/lib/types";

interface StudentReportDraft {
  childId: string;
  enrollmentId: string;
  attendance: AttendanceStatus;
  comprehensionScore: number | null;
  homework: string;
  parentNote: string;
}

export interface SessionReportModalProps {
  open: boolean;
  onClose: () => void;
  session: TutorSessionItem | null;
  onSubmit: (payload: SubmitSessionReportPayload) => Promise<void>;
  isSubmitting?: boolean;
  error?: string | null;
}

export function SessionReportModal({
  open,
  onClose,
  session,
  onSubmit,
  isSubmitting = false,
  error = null,
}: SessionReportModalProps) {
  const [topicSummary, setTopicSummary] = useState("");
  const [classNotes, setClassNotes] = useState("");
  const [drafts, setDrafts] = useState<StudentReportDraft[]>([]);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !session) return;
    setTopicSummary(session.topicSummary ?? "");
    setClassNotes(session.classNotes ?? "");
    setLocalError(null);
    setDrafts(
      session.roster.map((entry) => ({
        childId: entry.childId,
        enrollmentId: entry.enrollmentId,
        attendance: entry.report?.attendance ?? "PRESENT",
        comprehensionScore: entry.report?.comprehensionScore ?? null,
        homework: entry.report?.homework ?? "",
        parentNote: entry.report?.parentNote ?? "",
      }))
    );
  }, [open, session]);

  const updateDraft = (
    childId: string,
    patch: Partial<StudentReportDraft>
  ) => {
    setDrafts((prev) =>
      prev.map((d) => (d.childId === childId ? { ...d, ...patch } : d))
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (!topicSummary.trim()) {
      setLocalError("Ringkasan materi wajib diisi.");
      return;
    }

    await onSubmit({
      topicSummary: topicSummary.trim(),
      classNotes: classNotes.trim() || null,
      reports: drafts.map((d) => ({
        childId: d.childId,
        enrollmentId: d.enrollmentId,
        attendance: d.attendance,
        comprehensionScore: d.comprehensionScore,
        homework: d.homework.trim() || null,
        parentNote: d.parentNote.trim() || null,
      })),
    });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        session?.status === "COMPLETED"
          ? "Perbarui Laporan Sesi"
          : "Isi Laporan Sesi"
      }
      description={
        session
          ? `${session.program.title}, ${formatIndonesianDate(session.startAt)} (${formatSessionTimeRangeWib(session.startAt, session.endAt)})`
          : undefined
      }
      size="lg"
    >
      {session ? (
        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="space-y-3">
            <Input
              label="Ringkasan Materi"
              value={topicSummary}
              onChange={(e) => setTopicSummary(e.target.value)}
              placeholder="Contoh: Operasi Perkalian Pecahan"
              required
            />
            <Textarea
              label="Catatan Umum Kelas (opsional)"
              rows={2}
              value={classNotes}
              onChange={(e) => setClassNotes(e.target.value)}
              placeholder="Suasana belajar atau catatan bersama untuk seluruh murid."
            />
          </div>

          <div className="space-y-3 border-t border-sand-line pt-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-serif text-lg font-semibold text-sumi">
                Kehadiran & Perkembangan Murid
              </h3>
              <Badge tone="neutral">{session.roster.length} murid</Badge>
            </div>

            {session.roster.length === 0 ? (
              <p className="rounded-lg border border-dashed border-sand-border bg-sand/40 px-4 py-6 text-center text-sm text-sumi-muted">
                Belum ada murid terdaftar pada sesi ini. Anda tetap dapat
                menyimpan ringkasan materi kelas.
              </p>
            ) : (
              <ul className="space-y-4">
                {session.roster.map((student) => {
                  const draft = drafts.find(
                    (d) => d.childId === student.childId
                  );
                  if (!draft) return null;

                  return (
                    <li
                      key={student.childId}
                      className="space-y-3.5 rounded-xl border border-sand-line bg-sand/30 p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="font-semibold text-sumi">
                            {student.childName}
                          </p>
                          <p className="text-xs text-sumi-muted">
                            {EDUCATION_LEVEL_LABELS[student.childLevel]}, kuota{" "}
                            {student.consumedSessions}/{student.totalSessions}{" "}
                            sesi
                          </p>
                        </div>
                        {student.isTrial ? (
                          <Badge tone="matcha">Sesi Trial</Badge>
                        ) : null}
                      </div>

                      {/* Attendance pills */}
                      <div className="space-y-1.5">
                        <p className="text-xs font-semibold text-sumi-stone">
                          Status Kehadiran
                        </p>
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                          {ATTENDANCE_STATUSES.map((status) => {
                            const active = draft.attendance === status;
                            const activeClass =
                              status === "PRESENT"
                                ? "border-matcha bg-matcha text-warm"
                                : status === "LATE"
                                  ? "border-amberink bg-amberink text-warm"
                                  : status === "ABSENT"
                                    ? "border-danger bg-danger text-warm"
                                    : "border-sumi bg-sumi text-warm";
                            return (
                              <button
                                key={status}
                                type="button"
                                aria-label={`${student.childName}: ${ATTENDANCE_STATUS_LABELS[status]}`}
                                aria-pressed={active}
                                onClick={() =>
                                  updateDraft(student.childId, {
                                    attendance: status,
                                  })
                                }
                                className={`min-h-[44px] rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                                  active
                                    ? activeClass
                                    : "border-sand-border bg-warm text-sumi hover:bg-sand"
                                }`}
                              >
                                {ATTENDANCE_STATUS_LABELS[status]}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Comprehension score 1..5 */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-semibold text-sumi-stone">
                            Skor Pemahaman (1 sampai 5, opsional)
                          </p>
                          {draft.comprehensionScore !== null ? (
                            <button
                              type="button"
                              onClick={() =>
                                updateDraft(student.childId, {
                                  comprehensionScore: null,
                                })
                              }
                              className="inline-flex min-h-[44px] items-center text-xs font-medium text-sumi-muted underline hover:text-sumi"
                            >
                              Kosongkan
                            </button>
                          ) : null}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {[1, 2, 3, 4, 5].map((score) => {
                            const selected = draft.comprehensionScore === score;
                            return (
                              <button
                                key={score}
                                type="button"
                                aria-label={`${student.childName}: Skor pemahaman ${score}`}
                                aria-pressed={selected}
                                onClick={() =>
                                  updateDraft(student.childId, {
                                    comprehensionScore: score,
                                  })
                                }
                                className={`inline-flex h-11 w-11 items-center justify-center rounded-lg border text-sm font-bold transition-colors ${
                                  selected
                                    ? "border-terracotta bg-terracotta text-warm"
                                    : "border-sand-border bg-warm text-sumi hover:bg-sand"
                                }`}
                              >
                                {score}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <Input
                          label={`Tugas / PR untuk ${student.childName}`}
                          value={draft.homework}
                          onChange={(e) =>
                            updateDraft(student.childId, {
                              homework: e.target.value,
                            })
                          }
                          placeholder="Contoh: Latihan halaman 12"
                        />
                        <Input
                          label={`Catatan Orang Tua untuk ${student.childName}`}
                          value={draft.parentNote}
                          onChange={(e) =>
                            updateDraft(student.childId, {
                              parentNote: e.target.value,
                            })
                          }
                          placeholder="Perkembangan singkat hari ini"
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {localError || error ? (
            <p
              role="alert"
              className="rounded-lg border border-danger/30 bg-danger-tint px-4 py-3 text-sm font-medium text-danger"
            >
              {localError || error}
            </p>
          ) : null}

          <div className="flex flex-wrap justify-end gap-2.5 border-t border-sand-line pt-4">
            <Button
              variant="outline"
              onClick={onClose}
              disabled={isSubmitting}
            >
              Batal
            </Button>
            <Button
              type="submit"
              loading={isSubmitting}
              disabled={isSubmitting}
            >
              Simpan Laporan Sesi
            </Button>
          </div>
        </form>
      ) : null}
    </Modal>
  );
}
