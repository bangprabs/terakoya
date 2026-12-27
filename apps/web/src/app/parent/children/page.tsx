"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { RoleGuard } from "@/components/layout/RoleGuard";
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
  Textarea,
} from "@/components/ui";
import { ApiClientError, apiClient } from "@/lib/api-client";
import {
  EDUCATION_LEVEL_LABELS,
  formatIndonesianDate,
  getInitials,
} from "@/lib/labels";
import type { ChildItem, EducationLevel } from "@/lib/types";

const LEVEL_OPTIONS: Array<{ value: EducationLevel; label: string }> = [
  { value: "PAUD_TK", label: "PAUD / TK" },
  { value: "SD", label: "SD" },
  { value: "SMP", label: "SMP" },
  { value: "SMA", label: "SMA" },
  { value: "UMUM", label: "Umum" },
];

interface ChildFormState {
  fullName: string;
  birthDate: string;
  level: EducationLevel;
  schoolName: string;
  notes: string;
}

const EMPTY_FORM: ChildFormState = {
  fullName: "",
  birthDate: "",
  level: "SD",
  schoolName: "",
  notes: "",
};

function toDateInputValue(iso: string | null): string {
  if (!iso) return "";
  return iso.slice(0, 10);
}

function ChildrenContent() {
  const [children, setChildren] = useState<ChildItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editingChild, setEditingChild] = useState<ChildItem | null>(null);
  const [form, setForm] = useState<ChildFormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<ChildItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const loadChildren = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiClient.get<ChildItem[]>("/children");
      setChildren(data);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal memuat daftar profil anak."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadChildren();
  }, [loadChildren]);

  const openCreateModal = () => {
    setEditingChild(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setFormOpen(true);
  };

  const openEditModal = (child: ChildItem) => {
    setEditingChild(child);
    setForm({
      fullName: child.fullName,
      birthDate: toDateInputValue(child.birthDate),
      level: child.level,
      schoolName: child.schoolName ?? "",
      notes: child.notes ?? "",
    });
    setFormError(null);
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.fullName.trim().length < 2) {
      setFormError("Nama lengkap anak minimal 2 karakter.");
      return;
    }

    setSaving(true);
    setFormError(null);
    setFeedback(null);

    const payload = editingChild
      ? {
          fullName: form.fullName.trim(),
          level: form.level,
          ...(form.birthDate ? { birthDate: form.birthDate } : {}),
          schoolName: form.schoolName.trim(),
          notes: form.notes.trim(),
        }
      : {
          fullName: form.fullName.trim(),
          level: form.level,
          ...(form.birthDate ? { birthDate: form.birthDate } : {}),
          ...(form.schoolName.trim()
            ? { schoolName: form.schoolName.trim() }
            : {}),
          ...(form.notes.trim() ? { notes: form.notes.trim() } : {}),
        };

    try {
      if (editingChild) {
        const updated = await apiClient.patch<ChildItem>(
          `/children/${editingChild.id}`,
          payload
        );
        setChildren((prev) =>
          prev.map((c) => (c.id === updated.id ? updated : c))
        );
        setFeedback(`Profil ${updated.fullName} berhasil diperbarui.`);
      } else {
        const created = await apiClient.post<ChildItem>("/children", payload);
        setChildren((prev) => [...prev, created]);
        setFeedback(`Profil ${created.fullName} berhasil ditambahkan.`);
      }
      setFormOpen(false);
    } catch (err) {
      setFormError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal menyimpan data anak."
      );
    } finally {
      setSaving(false);
    }
  };

  const openDeleteModal = (child: ChildItem) => {
    setDeleteTarget(child);
    setDeleteError(null);
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError(null);
    setFeedback(null);
    try {
      await apiClient.del(`/children/${deleteTarget.id}`);
      setChildren((prev) => prev.filter((c) => c.id !== deleteTarget.id));
      setFeedback(`Profil ${deleteTarget.fullName} berhasil dihapus.`);
      setDeleteTarget(null);
    } catch (err) {
      setDeleteError(
        err instanceof ApiClientError
          ? err.message
          : "Profil anak tidak dapat dihapus saat ini."
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6 md:py-10">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h1 className="font-serif text-3xl font-semibold text-sumi">
            Profil Anak
          </h1>
          <p className="text-sm text-sumi-muted">
            Kelola data anak untuk memudahkan pendaftaran kelas dan pemantauan
            perkembangan belajar.
          </p>
        </div>

        <Button onClick={openCreateModal}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Tambah Anak</span>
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

      {loading ? (
        <LoadingState label="Memuat daftar profil anak..." />
      ) : error ? (
        <ErrorState message={error} onRetry={loadChildren} />
      ) : children.length === 0 ? (
        <EmptyState
          title="Belum ada profil anak"
          description="Tambahkan profil anak pertama Anda untuk mulai mendaftar les dan memantau kehadiran."
          action={
            <Button onClick={openCreateModal}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Tambah Profil Anak</span>
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {children.map((child) => (
            <Card key={child.id} className="flex flex-col justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <span
                  aria-hidden="true"
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-sand-line bg-sand font-serif text-base font-semibold text-sumi"
                >
                  {getInitials(child.fullName)}
                </span>
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-serif text-xl font-semibold text-sumi">
                      {child.fullName}
                    </h2>
                    <Badge tone="sumi">
                      {EDUCATION_LEVEL_LABELS[child.level]}
                    </Badge>
                  </div>
                  {child.schoolName ? (
                    <p className="text-sm text-sumi-muted">{child.schoolName}</p>
                  ) : null}
                  {child.birthDate ? (
                    <p className="text-xs text-sumi-stone">
                      Tanggal lahir: {formatIndonesianDate(child.birthDate)}
                    </p>
                  ) : null}
                  {child.notes ? (
                    <p className="pt-1 text-xs leading-relaxed text-sumi-muted">
                      Catatan: {child.notes}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="flex flex-wrap justify-end gap-2 border-t border-sand-line pt-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => openEditModal(child)}
                >
                  <Pencil className="h-4 w-4" aria-hidden="true" />
                  <span>Ubah</span>
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => openDeleteModal(child)}
                  className="text-danger hover:bg-danger-tint"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  <span>Hapus</span>
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Create / Edit modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingChild ? "Ubah Profil Anak" : "Tambah Profil Anak"}
        size="md"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <Input
            label="Nama Lengkap Anak"
            required
            value={form.fullName}
            onChange={(e) =>
              setForm((prev) => ({ ...prev, fullName: e.target.value }))
            }
            placeholder="Contoh: Nadia Putri"
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Select
              label="Jenjang Pendidikan"
              value={form.level}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  level: e.target.value as EducationLevel,
                }))
              }
              options={LEVEL_OPTIONS}
            />
            <Input
              label="Tanggal Lahir (opsional)"
              type="date"
              value={form.birthDate}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, birthDate: e.target.value }))
              }
            />
          </div>
          <Input
            label="Asal Sekolah (opsional)"
            value={form.schoolName}
            onChange={(e) =>
              setForm((prev) => ({ ...prev, schoolName: e.target.value }))
            }
            placeholder="Contoh: SDN 1 Depok"
          />
          <Textarea
            label="Catatan Belajar atau Kebutuhan Khusus (opsional)"
            rows={3}
            value={form.notes}
            onChange={(e) =>
              setForm((prev) => ({ ...prev, notes: e.target.value }))
            }
            placeholder="Contoh: Lebih cepat paham dengan latihan soal bertahap."
          />

          {formError ? (
            <p role="alert" className="text-sm font-medium text-danger">
              {formError}
            </p>
          ) : null}

          <div className="flex justify-end gap-2.5 pt-2">
            <Button
              variant="outline"
              onClick={() => setFormOpen(false)}
              disabled={saving}
            >
              Batal
            </Button>
            <Button type="submit" loading={saving} disabled={saving}>
              {editingChild ? "Simpan Perubahan" : "Tambahkan"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete confirmation modal */}
      <Modal
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        title="Hapus Profil Anak"
        size="sm"
      >
        {deleteTarget ? (
          <div className="space-y-4">
            <p className="text-sm leading-relaxed text-sumi-muted">
              Anda yakin ingin menghapus profil{" "}
              <strong className="text-sumi">{deleteTarget.fullName}</strong>?
              Profil tidak dapat dihapus jika masih memiliki pendaftaran aktif
              atau riwayat kelas.
            </p>
            {deleteError ? (
              <p
                role="alert"
                className="rounded-lg border border-danger/30 bg-danger-tint px-3.5 py-2.5 text-sm font-medium text-danger"
              >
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
                onClick={handleDelete}
              >
                Ya, Hapus
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

export default function ParentChildrenPage() {
  return (
    <AppShell mode="parent">
      <RoleGuard allowedRoles={["PARENT"]}>
        <ChildrenContent />
      </RoleGuard>
    </AppShell>
  );
}
