"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronDown, ChevronUp, Eye, EyeOff } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Button, Card, Input, LoadingState } from "@/components/ui";
import { ApiClientError } from "@/lib/api-client";
import { getDashboardPathForRole, useAuth } from "@/lib/auth-context";
import { isSafeRelativePath } from "@/lib/labels";

interface DemoAccount {
  label: string;
  roleLabel: string;
  email: string;
  password: string;
  description: string;
}

const DEMO_ACCOUNTS: DemoAccount[] = [
  {
    label: "Budi Santoso",
    roleLabel: "Orang Tua",
    email: "budi.ortu@terakoya.id",
    password: "Parent123!",
    description: "Memantau Alya dan Raka, tagihan, serta laporan sesi.",
  },
  {
    label: "Ibu Sari Wulandari",
    roleLabel: "Pemilik Tempat Les",
    email: "sari.les@terakoya.id",
    password: "Provider123!",
    description: "Mengelola Rumah Belajar Ibu Sari, program, dan saldo.",
  },
  {
    label: "Miss Nadia Kartika",
    roleLabel: "Tutor",
    email: "tutor.nadia@terakoya.id",
    password: "Tutor123!",
    description: "Mengisi jadwal mengajar, absensi, dan laporan sesi.",
  },
  {
    label: "Admin Terakoya",
    roleLabel: "Admin Platform",
    email: "admin@terakoya.id",
    password: "Admin123!",
    description: "Meninjau verifikasi penyedia dan pencairan dana.",
  },
];

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { login } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [demoLoadingEmail, setDemoLoadingEmail] = useState<string | null>(null);
  const [demoOpen, setDemoOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const nextPath = searchParams.get("next");

  const redirectAfterLogin = (role: Parameters<typeof getDashboardPathForRole>[0]) => {
    if (isSafeRelativePath(nextPath)) {
      router.push(nextPath);
      return;
    }
    router.push(getDashboardPathForRole(role));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError("Email dan kata sandi wajib diisi.");
      return;
    }

    setSubmitting(true);
    try {
      const user = await login(trimmedEmail, password);
      redirectAfterLogin(user.role);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal masuk. Periksa koneksi Anda lalu coba lagi."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoLogin = async (account: DemoAccount) => {
    setError(null);
    setDemoLoadingEmail(account.email);
    try {
      const user = await login(account.email, account.password);
      redirectAfterLogin(user.role);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal masuk ke akun demo. Pastikan database sudah di-seed."
      );
    } finally {
      setDemoLoadingEmail(null);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-10 sm:px-6 md:py-16">
      <div className="mb-6 space-y-1.5 text-center">
        <h1 className="font-serif text-3xl font-semibold text-sumi">
          Masuk ke Terakoya
        </h1>
        <p className="text-sm text-sumi-muted">
          Gunakan email dan kata sandi akun Anda untuk melanjutkan.
        </p>
      </div>

      <Card padding="lg" className="space-y-5">
        {error ? (
          <div
            role="alert"
            className="rounded-lg border border-danger/30 bg-danger-tint px-4 py-3 text-sm font-medium text-danger"
          >
            {error}
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <Input
            label="Alamat Email"
            type="email"
            autoComplete="email"
            placeholder="nama@email.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />

          <div className="relative">
            <Input
              label="Kata Sandi"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              placeholder="Masukkan kata sandi"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="pr-12"
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={
                showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"
              }
              className="absolute bottom-0 right-0 inline-flex h-[44px] w-[44px] items-center justify-center rounded-r-lg text-sumi-stone hover:text-sumi"
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Eye className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>

          <Button
            type="submit"
            size="lg"
            loading={submitting}
            disabled={demoLoadingEmail !== null}
            className="w-full"
          >
            Masuk
          </Button>
        </form>

        <p className="text-center text-sm text-sumi-muted">
          Belum punya akun?{" "}
          <Link
            href="/register"
            className="font-semibold text-terracotta-ink underline-offset-4 hover:underline"
          >
            Daftar di sini
          </Link>
        </p>
      </Card>

      {/* Collapsible Demo Accounts Panel */}
      <div className="mt-6 rounded-xl border border-sand-line bg-sand/70">
        <button
          type="button"
          onClick={() => setDemoOpen((prev) => !prev)}
          aria-expanded={demoOpen}
          className="flex min-h-[48px] w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm font-semibold text-sumi hover:bg-sand"
        >
          <span>Masuk Cepat Akun Demo</span>
          {demoOpen ? (
            <ChevronUp className="h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
          )}
        </button>

        {demoOpen ? (
          <div className="space-y-2.5 border-t border-sand-line p-4">
            <p className="text-xs leading-relaxed text-sumi-muted">
              Pilih salah satu akun contoh dari data seed lokal untuk mencoba
              setiap peran secara langsung.
            </p>
            {DEMO_ACCOUNTS.map((account) => (
              <div
                key={account.email}
                className="flex flex-col gap-2 rounded-lg border border-sand-line bg-warm p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="text-sm font-semibold text-sumi">
                    {account.label}{" "}
                    <span className="font-normal text-sumi-stone">
                      ({account.roleLabel})
                    </span>
                  </p>
                  <p className="truncate text-xs text-sumi-muted">
                    {account.email}
                  </p>
                  <p className="text-xs text-sumi-stone">
                    {account.description}
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  loading={demoLoadingEmail === account.email}
                  disabled={submitting || (demoLoadingEmail !== null && demoLoadingEmail !== account.email)}
                  onClick={() => handleDemoLogin(account)}
                  className="sm:shrink-0"
                >
                  Masuk
                </Button>
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <AppShell mode="public">
      <Suspense fallback={<LoadingState label="Menyiapkan halaman masuk..." />}>
        <LoginForm />
      </Suspense>
    </AppShell>
  );
}
