"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Pencil, Plus, Power, Trash2 } from "lucide-react";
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
  Select,
} from "@/components/ui";
import { AvailabilityEditor } from "@/components/workspace/AvailabilityEditor";
import {
  ProviderProgramForm,
  type ProgramSubmitPayload,
} from "@/components/workspace/ProviderProgramForm";
import { ApiClientError, apiClient } from "@/lib/api-client";
import {
  EDUCATION_LEVEL_LABELS,
  PROGRAM_TYPE_LABELS,
  formatIdr,
  formatScheduleRuleLabel,
} from "@/lib/labels";
import type {
  ProviderProgramItem,
  ProviderTutorItem,
  SubjectItem,
} from "@/lib/types";

function ProviderProgramsContent() {
  const [programs, setPrograms] = useState<ProviderProgramItem[]>([]);
  const [tutors, setTutors] = useState<ProviderTutorItem[]>([]);
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [selectedTutorId, setSelectedTutorId] = useState<string>("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Create / Edit modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProgram, setEditingProgram] =
    useState<ProviderProgramItem | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Delete / Deactivate modal
  const [deleteTarget, setDeleteTarget] =
    useState<ProviderProgramItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [progs, tuts, subs] = await Promise.all([
        apiClient.get<ProviderProgramItem[]>("/provider/programs"),
        apiClient.get<ProviderTutorItem[]>("/provider/tutors"),
        apiClient.get<SubjectItem[]>("/subjects"),
      ]);
      setPrograms(progs);
      setTutors(tuts);
      setSubjects(subs);
      setSelectedTutorId((prev) => {
        if (prev && tuts.some((t) => t.id === prev)) return prev;
        if (typeof window !== "undefined") {
          const queryTutorId = new URLSearchParams(window.location.search).get(
            "tutorId"
          );
          if (queryTutorId && tuts.some((t) => t.id === queryTutorId)) {
            return queryTutorId;
          }
        }
        return tuts[0]?.id ?? "";
      });
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal memuat daftar program dan tutor."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openCreateModal = () => {
    setEditingProgram(null);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (program: ProviderProgramItem) => {
    setEditingProgram(program);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmitProgram = async (payload: ProgramSubmitPayload) => {
    setSubmitting(true);
    setFormError(null);
    setFeedback(null);
    try {
      if (editingProgram) {
        const updated = await apiClient.patch<ProviderProgramItem>(
          `/provider/programs/${editingProgram.id}`,
          payload
        );
        setPrograms((prev) =>
          prev.map((p) => (p.id === updated.id ? updated : p))
        );
        setFeedback(`Program "${updated.title}" berhasil diperbarui.`);
      } else {
        const created = await apiClient.post<ProviderProgramItem>(
          "/provider/programs",
          payload
        );
        setPrograms((prev) => [created, ...prev]);
        setFeedback(`Program "${created.title}" berhasil dibuat.`);
      }
      setModalOpen(false);
      setEditingProgram(null);
    } catch (err) {
      setFormError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal menyimpan program."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDeactivate = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError(null);
    setFeedback(null);
    try {
      await apiClient.del(`/provider/programs/${deleteTarget.id}`);
      setPrograms((prev) =>
        prev.map((p) =>
          p.id === deleteTarget.id ? { ...p, isActive: false } : p
        )
      );
      setFeedback(`Program "${deleteTarget.title}" berhasil dinonaktifkan.`);
      setDeleteTarget(null);
    } catch (err) {
      setDeleteError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal menonaktifkan program."
      );
    } finally {
      setDeleting(false);
    }
  };

  const handleReactivate = async (program: ProviderProgramItem) => {
    setActionError(null);
    setFeedback(null);
    try {
      const updated = await apiClient.patch<ProviderProgramItem>(
        `/provider/programs/${program.id}`,
        { isActive: true }
      );
      setPrograms((prev) =>
        prev.map((p) => (p.id === updated.id ? updated : p))
      );
      setFeedback(`Program "${updated.title}" diaktifkan kembali.`);
    } catch (err) {
      setActionError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal mengaktifkan program."
      );
    }
  };

  const selectedTutor = tutors.find((t) => t.id === selectedTutorId) ?? null;

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-6 sm:px-6 md:py-10">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h1 className="font-serif text-3xl font-semibold text-sumi">
            Program & Ketersediaan Jadwal
          </h1>
          <p className="text-sm text-sumi-muted">
            Buat kelas grup dengan jadwal mingguan tetap atau paket privat
            1-on-1, lalu atur ketersediaan jam mengajar tutor.
          </p>
        </div>
        <Button
          onClick={openCreateModal}
          disabled={loading || tutors.length === 0 || subjects.length === 0}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Tambah Program
        </Button>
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

      {loading ? (
        <LoadingState label="Memuat daftar program..." />
      ) : error ? (
        <ErrorState message={error} onRetry={loadData} />
      ) : (
        <>
          {programs.length === 0 ? (
            <EmptyState
              title="Belum ada program les"
              description="Tambahkan program kelas grup atau privat pertama agar orang tua dapat mulai mendaftar."
              action={
                <Button onClick={openCreateModal}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Buat Program Pertama
                </Button>
              }
            />
          ) : (
            <ul className="grid gap-4 md:grid-cols-2">
              {programs.map((program) => {
                const activePackages = program.packageOptions.filter(
                  (o) => o.isActive
                );
                return (
                  <li key={program.id}>
                    <Card className="flex h-full flex-col justify-between gap-4">
                      <div className="space-y-2.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge tone="sumi">
                            {PROGRAM_TYPE_LABELS[program.type]}
                          </Badge>
                          <Badge tone="neutral">
                            {EDUCATION_LEVEL_LABELS[program.level]}
                          </Badge>
                          <Badge tone={program.isActive ? "matcha" : "danger"}>
                            {program.isActive ? "Aktif" : "Nonaktif"}
                          </Badge>
                          {program.trialEnabled ? (
                            <Badge tone="terracotta">
                              Trial{" "}
                              {formatIdr(program.trialPrice, {
                                freeLabel: true,
                              })}
                            </Badge>
                          ) : null}
                        </div>

                        <div>
                          <h2 className="font-serif text-xl font-semibold text-sumi">
                            {program.title}
                          </h2>
                          <p className="text-xs text-sumi-muted">
                            {program.subject.name}, tutor{" "}
                            <strong className="text-sumi">
                              {program.tutor.displayName}
                            </strong>
                            , {program.durationMinutes} menit/sesi
                          </p>
                        </div>

                        {program.type === "GROUP" ? (
                          <div className="space-y-1 text-xs text-sumi-stone">
                            <p className="font-semibold text-sumi">
                              {formatIdr(program.packagePrice)} /{" "}
                              {program.sessionsPerPackage} sesi (maks.{" "}
                              {program.maxStudents} murid)
                            </p>
                            {program.scheduleRules.map((rule) => (
                              <p key={rule.id}>
                                {formatScheduleRuleLabel(rule)}
                              </p>
                            ))}
                          </div>
                        ) : (
                          <div className="space-y-1 text-xs text-sumi-stone">
                            {activePackages.map((opt) => (
                              <p key={opt.id}>
                                <strong className="text-sumi">
                                  {opt.label}:
                                </strong>{" "}
                                {opt.sessionCount} sesi,{" "}
                                {formatIdr(opt.price, { freeLabel: true })}
                              </p>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-2 border-t border-sand-line pt-3">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => openEditModal(program)}
                        >
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                          Edit
                        </Button>
                        {program.isActive ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-danger hover:bg-danger-tint"
                            onClick={() => {
                              setDeleteTarget(program);
                              setDeleteError(null);
                            }}
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                            Nonaktifkan
                          </Button>
                        ) : (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => handleReactivate(program)}
                          >
                            <Power className="h-4 w-4" aria-hidden="true" />
                            Aktifkan Lagi
                          </Button>
                        )}
                      </div>
                    </Card>
                  </li>
                );
              })}
            </ul>
          )}

          {/* Availability Editor Section */}
          <section
            id="ketersediaan"
            className="scroll-mt-24 space-y-4 border-t border-sand-line pt-8"
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div className="space-y-1">
                <h2 className="font-serif text-2xl font-semibold text-sumi">
                  Ketersediaan & Tanggal Libur Tutor
                </h2>
                <p className="text-sm text-sumi-muted">
                  Slot ketersediaan dipakai untuk memunculkan jam kosong pada
                  pendaftaran program privat.
                </p>
              </div>
              {tutors.length > 0 ? (
                <div className="w-full sm:w-72">
                  <Select
                    label="Pilih Tutor"
                    value={selectedTutorId}
                    onChange={(e) => setSelectedTutorId(e.target.value)}
                    options={tutors.map((t) => ({
                      value: t.id,
                      label: t.isOwnerTutor
                        ? `${t.displayName} (Pemilik)`
                        : t.displayName,
                    }))}
                  />
                </div>
              ) : null}
            </div>

            {selectedTutor ? (
              <AvailabilityEditor
                tutorId={selectedTutor.id}
                tutorName={selectedTutor.displayName}
              />
            ) : (
              <EmptyState
                title="Belum ada tutor"
                description="Tambahkan tutor terlebih dahulu untuk mengatur ketersediaan jadwal."
              />
            )}
          </section>
        </>
      )}

      {/* Program create/edit modal */}
      <Modal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingProgram(null);
        }}
        title={editingProgram ? "Ubah Program Les" : "Tambah Program Baru"}
        description="Lengkapi detail program untuk ditampilkan di halaman publik Anda."
        size="lg"
      >
        {modalOpen ? (
          <ProviderProgramForm
            initialProgram={editingProgram}
            tutors={tutors}
            subjects={subjects}
            onSubmit={handleSubmitProgram}
            onCancel={() => {
              setModalOpen(false);
              setEditingProgram(null);
            }}
            isSubmitting={submitting}
            error={formError}
          />
        ) : null}
      </Modal>

      {/* Deactivate program confirmation */}
      <Modal
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        title="Nonaktifkan Program"
        size="sm"
      >
        {deleteTarget ? (
          <div className="space-y-4">
            <p className="text-sm text-sumi-muted">
              Nonaktifkan program{" "}
              <strong className="text-sumi">{deleteTarget.title}</strong>?
              Program yang memiliki pendaftaran aktif atau menunggu pembayaran
              tidak dapat dinonaktifkan.
            </p>
            {deleteError ? (
              <p role="alert" className="text-sm font-medium text-danger">
                {deleteError}
              </p>
            ) : null}
            <div className="flex justify-end gap-2.5">
              <Button
                variant="outline"
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
              >
                Batal
              </Button>
              <Button
                variant="danger"
                loading={deleting}
                disabled={deleting}
                onClick={handleConfirmDeactivate}
              >
                Ya, Nonaktifkan
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

export default function ProviderProgramsPage() {
  return (
    <AppShell mode="provider">
      <RoleGuard allowedRoles={["PROVIDER_OWNER"]}>
        <ProviderProgramsContent />
      </RoleGuard>
    </AppShell>
  );
}
