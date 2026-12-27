"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Eye, FileText, ImagePlus, Save, ShieldCheck, Upload } from "lucide-react";
import { VERIFICATION_DOC_TYPES } from "@terakoya/shared";
import { AppShell } from "@/components/layout/AppShell";
import { RoleGuard } from "@/components/layout/RoleGuard";
import {
  Button,
  Card,
  ErrorState,
  Input,
  LoadingState,
  Select,
  StatusBadge,
  Textarea,
} from "@/components/ui";
import { BlobDocumentModal } from "@/components/workspace/BlobDocumentModal";
import { ApiClientError, apiClient, getFileUrl } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import {
  VERIFICATION_DOC_TYPE_LABELS,
  formatDateTimeWib,
  formatFileSize,
} from "@/lib/labels";
import type {
  ProviderPhotoUploadResult,
  ProviderProfile,
  VerificationDocType,
  VerificationDocUploadResult,
  VerificationDocumentItem,
} from "@/lib/types";

function ProviderProfileContent() {
  const { refreshMe } = useAuth();
  const [profile, setProfile] = useState<ProviderProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Editable profile fields
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [description, setDescription] = useState("");
  const [educationBackground, setEducationBackground] = useState("");
  const [teachingMethod, setTeachingMethod] = useState("");
  const [city, setCity] = useState("");
  const [district, setDistrict] = useState("");
  const [address, setAddress] = useState("");
  const [mapsUrl, setMapsUrl] = useState("");
  const [whatsappNumber, setWhatsappNumber] = useState("");
  const [bankName, setBankName] = useState("");
  const [bankAccountNumber, setBankAccountNumber] = useState("");
  const [bankAccountHolder, setBankAccountHolder] = useState("");
  const [isPublished, setIsPublished] = useState(true);

  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Photo upload
  const photoInputRef = useRef<HTMLInputElement>(null);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [photoFeedback, setPhotoFeedback] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);

  // Verification doc upload
  const docInputRef = useRef<HTMLInputElement>(null);
  const [docType, setDocType] = useState<VerificationDocType>("IJAZAH");
  const [docFile, setDocFile] = useState<File | null>(null);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [docFeedback, setDocFeedback] = useState<string | null>(null);
  const [docError, setDocError] = useState<string | null>(null);

  // Authenticated preview modal
  const [previewDoc, setPreviewDoc] = useState<VerificationDocumentItem | null>(
    null
  );

  const hydrateForm = useCallback((p: ProviderProfile) => {
    setProfile(p);
    setName(p.name);
    setSlug(p.slug);
    setDescription(p.description ?? "");
    setEducationBackground(p.educationBackground ?? "");
    setTeachingMethod(p.teachingMethod ?? "");
    setCity(p.city);
    setDistrict(p.district);
    setAddress(p.address ?? "");
    setMapsUrl(p.mapsUrl ?? "");
    setWhatsappNumber(p.whatsappNumber ?? "");
    setBankName(p.bankName ?? "");
    setBankAccountNumber(p.bankAccountNumber ?? "");
    setBankAccountHolder(p.bankAccountHolder ?? "");
    setIsPublished(p.isPublished);
  }, []);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiClient.get<ProviderProfile>("/provider/profile");
      hydrateForm(data);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal memuat profil penyedia les."
      );
    } finally {
      setLoading(false);
    }
  }, [hydrateForm]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveError(null);
    setSaveMessage(null);
    try {
      const updated = await apiClient.patch<ProviderProfile>(
        "/provider/profile",
        {
          name: name.trim(),
          slug: slug.trim().toLowerCase(),
          description: description.trim() || null,
          educationBackground: educationBackground.trim() || null,
          teachingMethod: teachingMethod.trim() || null,
          city: city.trim(),
          district: district.trim(),
          address: address.trim() || null,
          mapsUrl: mapsUrl.trim() || null,
          whatsappNumber: whatsappNumber.trim() || null,
          bankName: bankName.trim() || null,
          bankAccountNumber: bankAccountNumber.trim() || null,
          bankAccountHolder: bankAccountHolder.trim() || null,
          isPublished,
        }
      );
      hydrateForm(updated);
      setSaveMessage("Profil tempat les berhasil disimpan.");
      await refreshMe();
    } catch (err) {
      setSaveError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal menyimpan profil tempat les."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleUploadPhoto = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!photoFile) {
      setPhotoError("Pilih file foto JPG, PNG, atau WEBP terlebih dahulu.");
      return;
    }
    setUploadingPhoto(true);
    setPhotoError(null);
    setPhotoFeedback(null);
    try {
      const formData = new FormData();
      formData.append("file", photoFile);
      const res = await apiClient.upload<ProviderPhotoUploadResult>(
        "/provider/photos",
        formData
      );
      setProfile((prev) => (prev ? { ...prev, photos: res.photos } : prev));
      setPhotoFile(null);
      if (photoInputRef.current) photoInputRef.current.value = "";
      setPhotoFeedback("Foto fasilitas berhasil diunggah.");
    } catch (err) {
      setPhotoError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal mengunggah foto fasilitas."
      );
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleUploadDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docFile) {
      setDocError("Pilih file dokumen verifikasi terlebih dahulu.");
      return;
    }
    setUploadingDoc(true);
    setDocError(null);
    setDocFeedback(null);
    try {
      const formData = new FormData();
      formData.append("file", docFile);
      formData.append("documentType", docType);
      const res = await apiClient.upload<VerificationDocUploadResult>(
        "/provider/verification-documents",
        formData
      );
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              verificationStatus: res.verificationStatus,
              rejectionReason: null,
              verificationDocuments: [
                res.document,
                ...prev.verificationDocuments,
              ],
            }
          : prev
      );
      setDocFile(null);
      if (docInputRef.current) docInputRef.current.value = "";
      setDocFeedback(
        "Dokumen berhasil diunggah. Status verifikasi kini Menunggu Verifikasi admin."
      );
      await refreshMe();
    } catch (err) {
      setDocError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal mengunggah dokumen verifikasi."
      );
    } finally {
      setUploadingDoc(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <LoadingState label="Memuat profil tempat les..." />
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <ErrorState
          message={error ?? "Profil tidak ditemukan."}
          onRetry={loadProfile}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6 md:py-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h1 className="font-serif text-3xl font-semibold text-sumi">
            Profil & Verifikasi
          </h1>
          <p className="text-sm text-sumi-muted">
            Perbarui informasi yang dilihat orang tua, rekening bank tujuan
            pembayaran, foto ruang belajar, dan dokumen kredensial.
          </p>
        </div>
        <StatusBadge status={profile.verificationStatus} domain="verification" />
      </div>

      {/* Main profile form */}
      <Card>
        <form onSubmit={handleSaveProfile} className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Nama Tempat Les"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
            <Input
              label="Slug Tautan Publik"
              value={slug}
              onChange={(e) => setSlug(e.target.value.toLowerCase())}
              helperText={`Alamat profil: /p/${slug || "nama-tempat-les"}`}
              required
            />
          </div>

          <Textarea
            label="Deskripsi Singkat"
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Ceritakan pengalaman mengajar, suasana kelas, dan fokus pendampingan."
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <Textarea
              label="Latar Belakang Pendidikan"
              rows={3}
              value={educationBackground}
              onChange={(e) => setEducationBackground(e.target.value)}
              placeholder="Contoh: S1 Pendidikan Matematika UNY"
            />
            <Textarea
              label="Metode Mengajar"
              rows={3}
              value={teachingMethod}
              onChange={(e) => setTeachingMethod(e.target.value)}
              placeholder="Contoh: Diskusi konsep dasar dan latihan bertahap"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Kota / Kabupaten"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              required
            />
            <Input
              label="Kecamatan"
              value={district}
              onChange={(e) => setDistrict(e.target.value)}
              required
            />
          </div>

          <Textarea
            label="Alamat Lengkap"
            rows={2}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Nama jalan, nomor rumah, RT/RW, patokan lokasi"
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Tautan Google Maps (opsional)"
              type="url"
              value={mapsUrl}
              onChange={(e) => setMapsUrl(e.target.value)}
              placeholder="https://maps.google.com/..."
            />
            <Input
              label="Nomor WhatsApp"
              value={whatsappNumber}
              onChange={(e) => setWhatsappNumber(e.target.value)}
              placeholder="081234567890"
            />
          </div>

          <div className="space-y-4 rounded-xl border border-sand-line bg-sand/35 p-4">
            <div className="space-y-0.5">
              <h2 className="font-serif text-lg font-semibold text-sumi">
                Rekening Bank
              </h2>
              <p className="text-xs text-sumi-muted">
                Ditampilkan kepada orang tua untuk transfer manual dan menjadi
                tujuan pencairan dana online.
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Input
                label="Nama Bank"
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                placeholder="BCA / BRI / Mandiri"
              />
              <Input
                label="Nomor Rekening"
                value={bankAccountNumber}
                onChange={(e) => setBankAccountNumber(e.target.value)}
                placeholder="1234567890"
              />
              <Input
                label="Atas Nama Rekening"
                value={bankAccountHolder}
                onChange={(e) => setBankAccountHolder(e.target.value)}
                placeholder="Sesuai buku tabungan"
              />
            </div>
          </div>

          <label className="flex min-h-[44px] items-center gap-3 text-sm font-semibold text-sumi">
            <input
              type="checkbox"
              checked={isPublished}
              onChange={(e) => setIsPublished(e.target.checked)}
              className="h-5 w-5 rounded border-sand-border text-terracotta focus:ring-terracotta"
            />
            <span>Tayangkan profil di direktori publik Terakoya</span>
          </label>

          {saveError ? (
            <p
              role="alert"
              className="rounded-lg border border-danger/30 bg-danger-tint px-4 py-3 text-sm font-medium text-danger"
            >
              {saveError}
            </p>
          ) : null}
          {saveMessage ? (
            <p
              role="status"
              className="rounded-lg border border-matcha/30 bg-matcha-tint px-4 py-3 text-sm font-medium text-matcha-ink"
            >
              {saveMessage}
            </p>
          ) : null}

          <div className="flex justify-end">
            <Button type="submit" loading={saving} disabled={saving}>
              <Save className="h-4 w-4" aria-hidden="true" />
              Simpan Perubahan Profil
            </Button>
          </div>
        </form>
      </Card>

      {/* Facility photos */}
      <Card className="space-y-4">
        <div className="space-y-1">
          <h2 className="flex items-center gap-2 font-serif text-xl font-semibold text-sumi">
            <ImagePlus className="h-5 w-5 text-terracotta-ink" aria-hidden="true" />
            Foto Fasilitas & Ruang Belajar
          </h2>
          <p className="text-xs text-sumi-muted">
            Format JPG, PNG, atau WEBP. Foto ditampilkan di halaman publik Anda.
          </p>
        </div>

        <form
          onSubmit={handleUploadPhoto}
          className="flex flex-col gap-3 sm:flex-row sm:items-end"
        >
          <div className="min-w-0 flex-1 space-y-1.5">
            <label
              htmlFor="facility-photo-input"
              className="block text-sm font-semibold text-sumi"
            >
              Pilih Foto Baru
            </label>
            <input
              ref={photoInputRef}
              id="facility-photo-input"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => setPhotoFile(e.target.files?.[0] ?? null)}
              className="block min-h-[44px] w-full rounded-lg border border-sand-border bg-warm px-3 py-2 text-sm text-sumi file:mr-3 file:rounded-md file:border-0 file:bg-sand file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-sumi"
            />
          </div>
          <Button
            type="submit"
            variant="secondary"
            loading={uploadingPhoto}
            disabled={uploadingPhoto || !photoFile}
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            Unggah Foto
          </Button>
        </form>

        {photoError ? (
          <p role="alert" className="text-sm font-medium text-danger">
            {photoError}
          </p>
        ) : null}
        {photoFeedback ? (
          <p role="status" className="text-sm font-medium text-matcha-ink">
            {photoFeedback}
          </p>
        ) : null}

        {profile.photos.length === 0 ? (
          <p className="rounded-lg border border-dashed border-sand-border bg-sand/30 px-4 py-6 text-center text-sm text-sumi-muted">
            Belum ada foto ruang belajar yang diunggah.
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
            {profile.photos.map((photoUrl, idx) => (
              <div
                key={`${photoUrl}-${idx}`}
                className="overflow-hidden rounded-lg border border-sand-line bg-sand/40"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={getFileUrl(photoUrl)}
                  alt={`Foto fasilitas ${profile.name} ${idx + 1}`}
                  className="aspect-[4/3] w-full object-cover"
                />
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Verification documents */}
      <Card id="verifikasi" className="scroll-mt-24 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="flex items-center gap-2 font-serif text-xl font-semibold text-sumi">
              <ShieldCheck className="h-5 w-5 text-matcha-ink" aria-hidden="true" />
              Dokumen Verifikasi Kredensial
            </h2>
            <p className="text-xs text-sumi-muted">
              Unggah ijazah, sertifikat pengajar, atau KTP agar admin dapat
              memverifikasi tempat les Anda. Dokumen hanya bisa dilihat oleh
              Anda dan admin platform.
            </p>
          </div>
          <StatusBadge
            status={profile.verificationStatus}
            domain="verification"
          />
        </div>

        {profile.verificationStatus === "REJECTED" && profile.rejectionReason ? (
          <p
            role="alert"
            className="rounded-lg border border-danger/30 bg-danger-tint px-4 py-3 text-sm text-danger"
          >
            Alasan penolakan sebelumnya: {profile.rejectionReason}
          </p>
        ) : null}

        <form
          onSubmit={handleUploadDoc}
          className="grid gap-3 rounded-xl border border-sand-line bg-sand/30 p-4 sm:grid-cols-[0.9fr_1.4fr_auto] sm:items-end"
        >
          <Select
            label="Jenis Dokumen"
            value={docType}
            onChange={(e) => setDocType(e.target.value as VerificationDocType)}
            options={VERIFICATION_DOC_TYPES.map((t) => ({
              value: t,
              label: VERIFICATION_DOC_TYPE_LABELS[t],
            }))}
          />
          <div className="min-w-0 space-y-1.5">
            <label
              htmlFor="verification-doc-input"
              className="block text-sm font-semibold text-sumi"
            >
              File Dokumen (JPG, PNG, WEBP, PDF)
            </label>
            <input
              ref={docInputRef}
              id="verification-doc-input"
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              onChange={(e) => setDocFile(e.target.files?.[0] ?? null)}
              className="block min-h-[44px] w-full rounded-lg border border-sand-border bg-warm px-3 py-2 text-sm text-sumi file:mr-3 file:rounded-md file:border-0 file:bg-sand file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-sumi"
            />
          </div>
          <Button
            type="submit"
            loading={uploadingDoc}
            disabled={uploadingDoc || !docFile}
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            Unggah
          </Button>
        </form>

        {docError ? (
          <p role="alert" className="text-sm font-medium text-danger">
            {docError}
          </p>
        ) : null}
        {docFeedback ? (
          <p role="status" className="text-sm font-medium text-matcha-ink">
            {docFeedback}
          </p>
        ) : null}

        {profile.verificationDocuments.length === 0 ? (
          <p className="rounded-lg border border-dashed border-sand-border bg-sand/30 px-4 py-6 text-center text-sm text-sumi-muted">
            Belum ada dokumen verifikasi yang diunggah.
          </p>
        ) : (
          <ul className="space-y-2.5">
            {profile.verificationDocuments.map((doc) => (
              <li
                key={doc.id}
                className="flex flex-col gap-3 rounded-lg border border-sand-line bg-warm p-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <FileText className="mt-0.5 h-5 w-5 shrink-0 text-sumi-stone" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-sumi">
                      {doc.originalName}
                    </p>
                    <p className="text-xs text-sumi-muted">
                      {VERIFICATION_DOC_TYPE_LABELS[doc.docType]},{" "}
                      {formatFileSize(doc.sizeBytes)}, diunggah{" "}
                      {formatDateTimeWib(doc.createdAt)}
                    </p>
                  </div>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPreviewDoc(doc)}
                >
                  <Eye className="h-4 w-4" aria-hidden="true" />
                  Pratinjau
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <BlobDocumentModal
        open={previewDoc !== null}
        onClose={() => setPreviewDoc(null)}
        title={
          previewDoc
            ? VERIFICATION_DOC_TYPE_LABELS[previewDoc.docType]
            : "Dokumen Verifikasi"
        }
        fileUrl={previewDoc?.fileUrl ?? null}
        fileName={previewDoc?.originalName}
      />
    </div>
  );
}

export default function ProviderProfilePage() {
  return (
    <AppShell mode="provider">
      <RoleGuard allowedRoles={["PROVIDER_OWNER"]}>
        <ProviderProfileContent />
      </RoleGuard>
    </AppShell>
  );
}
