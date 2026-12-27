"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AppShell } from "@/components/layout/AppShell";
import { Button, Card, Input, LoadingState } from "@/components/ui";
import { ApiClientError } from "@/lib/api-client";
import { getDashboardPathForRole, useAuth } from "@/lib/auth-context";

type RegisterRole = "PARENT" | "PROVIDER_OWNER";

function RegisterForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { register } = useAuth();

  const initialRole: RegisterRole =
    searchParams.get("role") === "PROVIDER_OWNER" ? "PROVIDER_OWNER" : "PARENT";

  const [role, setRole] = useState<RegisterRole>(initialRole);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [providerName, setProviderName] = useState("");
  const [city, setCity] = useState("");
  const [district, setDistrict] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const validate = (): boolean => {
    const errors: Record<string, string> = {};
    if (fullName.trim().length < 2) {
      errors.fullName = "Nama lengkap minimal 2 karakter.";
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      errors.email = "Format alamat email belum valid.";
    }
    if (phone.trim().length > 0 && phone.trim().length < 8) {
      errors.phone = "Nomor telepon minimal 8 digit jika diisi.";
    }
    if (password.length < 8) {
      errors.password = "Kata sandi minimal 8 karakter.";
    }
    if (role === "PROVIDER_OWNER") {
      if (providerName.trim().length > 0 && providerName.trim().length < 2) {
        errors.providerName = "Nama tempat les minimal 2 karakter.";
      }
      if (city.trim().length < 2) {
        errors.city = "Kota atau kabupaten wajib diisi.";
      }
      if (district.trim().length < 2) {
        errors.district = "Kecamatan wajib diisi.";
      }
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!validate()) return;

    setSubmitting(true);
    try {
      const user = await register({
        role,
        fullName: fullName.trim(),
        email: email.trim(),
        password,
        phone: phone.trim() || undefined,
        ...(role === "PROVIDER_OWNER"
          ? {
              providerName: providerName.trim() || undefined,
              city: city.trim() || undefined,
              district: district.trim() || undefined,
            }
          : {}),
      });
      router.push(getDashboardPathForRole(user.role));
    } catch (err) {
      setFormError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal membuat akun. Silakan coba lagi."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-lg px-4 py-10 sm:px-6 md:py-14">
      <div className="mb-6 space-y-1.5 text-center">
        <h1 className="font-serif text-3xl font-semibold text-sumi">
          Buat Akun Terakoya
        </h1>
        <p className="text-sm text-sumi-muted">
          Pilih peran Anda terlebih dahulu agar fitur yang muncul sesuai
          kebutuhan.
        </p>
      </div>

      <Card padding="lg" className="space-y-6">
        {formError ? (
          <div
            role="alert"
            className="rounded-lg border border-danger/30 bg-danger-tint px-4 py-3 text-sm font-medium text-danger"
          >
            {formError}
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="space-y-5" noValidate>
          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold text-sumi">
              Daftar sebagai
            </legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <label
                className={`flex min-h-[44px] cursor-pointer items-start gap-3 rounded-lg border p-3.5 transition-colors ${
                  role === "PARENT"
                    ? "border-terracotta bg-terracotta-tint/50"
                    : "border-sand-border bg-warm hover:bg-sand/60"
                }`}
              >
                <input
                  type="radio"
                  name="role"
                  value="PARENT"
                  checked={role === "PARENT"}
                  onChange={() => setRole("PARENT")}
                  className="mt-1 h-4 w-4 accent-terracotta"
                />
                <span className="space-y-0.5">
                  <span className="block text-sm font-semibold text-sumi">
                    Orang Tua / Wali
                  </span>
                  <span className="block text-xs text-sumi-muted">
                    Mencari les dan memantau belajar anak.
                  </span>
                </span>
              </label>

              <label
                className={`flex min-h-[44px] cursor-pointer items-start gap-3 rounded-lg border p-3.5 transition-colors ${
                  role === "PROVIDER_OWNER"
                    ? "border-terracotta bg-terracotta-tint/50"
                    : "border-sand-border bg-warm hover:bg-sand/60"
                }`}
              >
                <input
                  type="radio"
                  name="role"
                  value="PROVIDER_OWNER"
                  checked={role === "PROVIDER_OWNER"}
                  onChange={() => setRole("PROVIDER_OWNER")}
                  className="mt-1 h-4 w-4 accent-terracotta"
                />
                <span className="space-y-0.5">
                  <span className="block text-sm font-semibold text-sumi">
                    Pemilik Tempat Les
                  </span>
                  <span className="block text-xs text-sumi-muted">
                    Membuka profil publik, program, dan jadwal.
                  </span>
                </span>
              </label>
            </div>
          </fieldset>

          <Input
            label="Nama Lengkap"
            autoComplete="name"
            placeholder="Nama sesuai identitas"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            error={fieldErrors.fullName}
            required
          />

          <Input
            label="Alamat Email"
            type="email"
            autoComplete="email"
            placeholder="nama@email.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={fieldErrors.email}
            required
          />

          <Input
            label="Nomor WhatsApp / Telepon (opsional)"
            type="tel"
            autoComplete="tel"
            placeholder="08xxxxxxxxxx"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            error={fieldErrors.phone}
          />

          <Input
            label="Kata Sandi"
            type="password"
            autoComplete="new-password"
            placeholder="Minimal 8 karakter"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={fieldErrors.password}
            required
          />

          {role === "PROVIDER_OWNER" ? (
            <div className="space-y-4 border-t border-sand-line pt-4">
              <p className="text-sm font-semibold text-sumi">
                Informasi awal tempat les
              </p>
              <Input
                label="Nama Tempat Les (opsional)"
                placeholder="Contoh: Rumah Belajar Cempaka"
                helperText="Jika dikosongkan, nama lengkap Anda dipakai sementara."
                value={providerName}
                onChange={(e) => setProviderName(e.target.value)}
                error={fieldErrors.providerName}
              />
              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="Kota / Kabupaten"
                  placeholder="Contoh: Sleman"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  error={fieldErrors.city}
                  required
                />
                <Input
                  label="Kecamatan"
                  placeholder="Contoh: Depok"
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  error={fieldErrors.district}
                  required
                />
              </div>
            </div>
          ) : null}

          <Button type="submit" size="lg" loading={submitting} className="w-full">
            Daftar Akun
          </Button>
        </form>

        <p className="text-center text-sm text-sumi-muted">
          Sudah punya akun?{" "}
          <Link
            href="/login"
            className="font-semibold text-terracotta-ink underline-offset-4 hover:underline"
          >
            Masuk di sini
          </Link>
        </p>
      </Card>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <AppShell mode="public">
      <Suspense fallback={<LoadingState label="Menyiapkan formulir pendaftaran..." />}>
        <RegisterForm />
      </Suspense>
    </AppShell>
  );
}
