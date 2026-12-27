"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CalendarClock, Plus, UserPlus } from "lucide-react";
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
  Textarea,
} from "@/components/ui";
import { ApiClientError, apiClient } from "@/lib/api-client";
import type { ProviderTutorItem } from "@/lib/types";

function ProviderTutorsContent() {
  const [tutors, setTutors] = useState<ProviderTutorItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  // Create tutor modal
  const [createOpen, setCreateOpen] = useState(false);
  const [fullName, setFullName] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [education, setEducation] = useState("");
  const [specialties, setSpecialties] = useState("");
  const [bio, setBio] = useState("");
  const [canManageAvailability, setCanManageAvailability] = useState(true);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const loadTutors = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiClient.get<ProviderTutorItem[]>("/provider/tutors");
      setTutors(data);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal memuat daftar tutor."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTutors();
  }, [loadTutors]);

  const resetForm = () => {
    setFullName("");
    setDisplayName("");
    setEmail("");
    setPassword("");
    setPhone("");
    setEducation("");
    setSpecialties("");
    setBio("");
    setCanManageAvailability(true);
    setCreateError(null);
  };

  const handleCreateTutor = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setCreateError(null);
    setFeedback(null);
    try {
      const created = await apiClient.post<ProviderTutorItem>(
        "/provider/tutors",
        {
          fullName: fullName.trim(),
          displayName: displayName.trim() || undefined,
          email: email.trim(),
          password,
          phone: phone.trim() || null,
          education: education.trim() || null,
          specialties: specialties.trim() || null,
          bio: bio.trim() || null,
          canManageAvailability,
        }
      );
      setTutors((prev) => [...prev, created]);
      setFeedback(`Akun tutor ${created.displayName} berhasil ditambahkan.`);
      setCreateOpen(false);
      resetForm();
    } catch (err) {
      setCreateError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal menambahkan tutor baru."
      );
    } finally {
      setCreating(false);
    }
  };

  const handleToggleTutor = async (
    tutor: ProviderTutorItem,
    patch: { isActive?: boolean; canManageAvailability?: boolean }
  ) => {
    setUpdatingId(tutor.id);
    setActionError(null);
    setFeedback(null);
    try {
      const updated = await apiClient.patch<ProviderTutorItem>(
        `/provider/tutors/${tutor.id}`,
        patch
      );
      setTutors((prev) =>
        prev.map((t) => (t.id === tutor.id ? updated : t))
      );
      setFeedback(`Pengaturan tutor ${updated.displayName} diperbarui.`);
    } catch (err) {
      setActionError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal memperbarui data tutor."
      );
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6 md:py-10">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h1 className="font-serif text-3xl font-semibold text-sumi">
            Tim Tutor
          </h1>
          <p className="text-sm text-sumi-muted">
            Tambahkan pengajar untuk membantu kelas grup atau privat, lalu atur
            izin pengelolaan jadwal masing-masing tutor.
          </p>
        </div>
        <Button
          onClick={() => {
            resetForm();
            setCreateOpen(true);
          }}
        >
          <UserPlus className="h-4 w-4" aria-hidden="true" />
          Tambah Tutor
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
        <LoadingState label="Memuat daftar tutor..." />
      ) : error ? (
        <ErrorState message={error} onRetry={loadTutors} />
      ) : tutors.length === 0 ? (
        <EmptyState
          title="Belum ada tutor terdaftar"
          description="Tambahkan tutor pertama untuk menugaskan program belajar."
          action={
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Tambah Tutor
            </Button>
          }
        />
      ) : (
        <ul className="space-y-4">
          {tutors.map((tutor) => (
            <li key={tutor.id}>
              <Card className="space-y-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-serif text-xl font-semibold text-sumi">
                        {tutor.displayName}
                      </h2>
                      {tutor.isOwnerTutor ? (
                        <Badge tone="terracotta">Pemilik / Pengajar Utama</Badge>
                      ) : (
                        <Badge tone="sumi">Tutor Tim</Badge>
                      )}
                      <Badge tone={tutor.isActive ? "matcha" : "neutral"}>
                        {tutor.isActive ? "Aktif" : "Nonaktif"}
                      </Badge>
                    </div>
                    <p className="text-sm text-sumi-muted">
                      {tutor.email}
                      {tutor.phone ? `, ${tutor.phone}` : ""}
                    </p>
                    {tutor.education || tutor.specialties ? (
                      <p className="text-xs text-sumi-stone">
                        {[tutor.education, tutor.specialties]
                          .filter(Boolean)
                          .join(" / ")}
                      </p>
                    ) : null}
                  </div>

                  <Link
                    href={`/provider/programs?tutorId=${encodeURIComponent(tutor.id)}#ketersediaan`}
                    className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-lg border border-sand-border bg-warm px-4 text-sm font-semibold text-sumi hover:bg-sand"
                  >
                    <CalendarClock className="h-4 w-4" aria-hidden="true" />
                    Atur Ketersediaan
                  </Link>
                </div>

                <div className="flex flex-wrap gap-4 border-t border-sand-line pt-3">
                  <label className="flex min-h-[44px] items-center gap-2.5 text-sm font-medium text-sumi">
                    <input
                      type="checkbox"
                      checked={tutor.canManageAvailability}
                      disabled={updatingId === tutor.id}
                      onChange={(e) =>
                        handleToggleTutor(tutor, {
                          canManageAvailability: e.target.checked,
                        })
                      }
                      className="h-5 w-5 rounded border-sand-border text-terracotta focus:ring-terracotta"
                    />
                    <span>Boleh atur ketersediaan sendiri</span>
                  </label>

                  <label className="flex min-h-[44px] items-center gap-2.5 text-sm font-medium text-sumi">
                    <input
                      type="checkbox"
                      checked={tutor.isActive}
                      disabled={tutor.isOwnerTutor || updatingId === tutor.id}
                      onChange={(e) =>
                        handleToggleTutor(tutor, {
                          isActive: e.target.checked,
                        })
                      }
                      className="h-5 w-5 rounded border-sand-border text-terracotta focus:ring-terracotta disabled:opacity-50"
                    />
                    <span>
                      Akun aktif
                      {tutor.isOwnerTutor
                        ? " (tutor pemilik selalu aktif)"
                        : ""}
                    </span>
                  </label>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Tambah Tutor Baru"
        description="Tutor dapat masuk menggunakan email dan kata sandi ini untuk mengisi laporan sesi."
        size="md"
      >
        <form onSubmit={handleCreateTutor} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Nama Lengkap"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Contoh: Dina Rahmawati"
              required
            />
            <Input
              label="Nama Panggilan (opsional)"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Contoh: Kak Dina"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Email Login"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="tutor@contoh.com"
              required
            />
            <Input
              label="Kata Sandi Awal"
              type="password"
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimal 8 karakter"
              required
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Nomor WhatsApp (opsional)"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="081234567890"
            />
            <Input
              label="Pendidikan (opsional)"
              value={education}
              onChange={(e) => setEducation(e.target.value)}
              placeholder="S1 Sastra Inggris"
            />
          </div>

          <Input
            label="Keahlian (opsional)"
            value={specialties}
            onChange={(e) => setSpecialties(e.target.value)}
            placeholder="Bahasa Inggris SD, Conversation"
          />

          <Textarea
            label="Bio Singkat (opsional)"
            rows={2}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="Pengalaman mengajar dan pendekatan belajar."
          />

          <label className="flex min-h-[44px] items-center gap-3 text-sm font-semibold text-sumi">
            <input
              type="checkbox"
              checked={canManageAvailability}
              onChange={(e) => setCanManageAvailability(e.target.checked)}
              className="h-5 w-5 rounded border-sand-border text-terracotta focus:ring-terracotta"
            />
            <span>Izinkan tutor mengelola jam ketersediaan sendiri</span>
          </label>

          {createError ? (
            <p role="alert" className="text-sm font-medium text-danger">
              {createError}
            </p>
          ) : null}

          <div className="flex justify-end gap-2.5 border-t border-sand-line pt-4">
            <Button
              variant="outline"
              onClick={() => setCreateOpen(false)}
              disabled={creating}
            >
              Batal
            </Button>
            <Button type="submit" loading={creating} disabled={creating}>
              Simpan Tutor
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export default function ProviderTutorsPage() {
  return (
    <AppShell mode="provider">
      <RoleGuard allowedRoles={["PROVIDER_OWNER"]}>
        <ProviderTutorsContent />
      </RoleGuard>
    </AppShell>
  );
}
