"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarClock, ClipboardList, Search, ShieldCheck } from "lucide-react";
import { ProviderCard } from "@/components/discovery/ProviderCard";
import { AppShell } from "@/components/layout/AppShell";
import { Button, EmptyState, ErrorState, LoadingState } from "@/components/ui";
import { ApiClientError, apiClient } from "@/lib/api-client";
import type { DiscoveryProviderItem } from "@/lib/types";

export function HomeContent() {
  const router = useRouter();
  const [searchTerm, setSearchTerm] = useState("");
  const [providers, setProviders] = useState<DiscoveryProviderItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchFeatured = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const items = await apiClient.get<DiscoveryProviderItem[]>(
        "/discovery/providers",
        {
          query: { limit: 6, sort: "recommended" },
          skipAuth: true,
        }
      );
      setProviders(items);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal memuat daftar tempat les. Pastikan server API aktif."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchFeatured();
  }, [fetchFeatured]);

  const handleHeroSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = searchTerm.trim();
    if (trimmed) {
      router.push(`/explore?q=${encodeURIComponent(trimmed)}`);
    } else {
      router.push("/explore");
    }
  };

  return (
    <AppShell mode="public">
      {/* Hero section */}
      <section className="border-b border-sand-line bg-washi">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 md:py-16 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)] lg:items-center lg:gap-12 lg:py-20">
          <div className="space-y-6">
            <h1 className="font-serif text-3xl font-semibold leading-tight tracking-tight text-sumi sm:text-4xl lg:text-[2.75rem]">
              Temukan tempat les lokal tepercaya untuk anak Anda
            </h1>
            <p className="max-w-xl text-base leading-relaxed text-sumi-muted sm:text-lg">
              Bandingkan jadwal kelas grup dan privat di lingkungan sekitar,
              periksa verifikasi pengajar, lalu pantau kehadiran serta catatan
              belajar anak dari satu tempat.
            </p>

            <form
              onSubmit={handleHeroSearch}
              className="flex flex-col gap-2.5 sm:flex-row"
              role="search"
              aria-label="Cari tempat les dari halaman utama"
            >
              <div className="relative flex-1">
                <label htmlFor="hero-search" className="sr-only">
                  Cari mata pelajaran, kota, atau nama tempat les
                </label>
                <Search
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-sumi-stone"
                  aria-hidden="true"
                />
                <input
                  id="hero-search"
                  type="search"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Cari Matematika, Calistung, Sleman..."
                  className="min-h-[48px] w-full rounded-lg border border-sand-border bg-warm pl-10 pr-4 text-sm text-sumi placeholder:text-sumi-stone/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-terracotta"
                />
              </div>
              <Button type="submit" size="lg" className="sm:shrink-0">
                Cari Tempat Les
              </Button>
            </form>

            <div className="flex flex-wrap items-center gap-4 pt-1">
              <Link
                href="/explore"
                className="inline-flex min-h-[44px] items-center text-sm font-semibold text-terracotta-ink underline-offset-4 hover:underline"
              >
                Lihat seluruh direktori
              </Link>
              <span aria-hidden="true" className="text-sand-border">
                |
              </span>
              <Link
                href="/register?role=PROVIDER_OWNER"
                className="inline-flex min-h-[44px] items-center text-sm font-semibold text-sumi underline-offset-4 hover:underline"
              >
                Daftarkan tempat les Anda
              </Link>
            </div>
          </div>

          <aside
            aria-label="Ringkasan alur Terakoya"
            className="rounded-xl border border-sand-line bg-sand p-6 sm:p-7"
          >
            <h2 className="font-serif text-xl font-semibold text-sumi">
              Belajar terasa tenang bagi orang tua dan pengajar
            </h2>
            <ul className="mt-5 divide-y divide-sand-line">
              <li className="flex gap-3.5 pb-4">
                <ShieldCheck
                  className="mt-0.5 h-5 w-5 shrink-0 text-matcha"
                  aria-hidden="true"
                />
                <div className="space-y-0.5">
                  <p className="text-sm font-semibold text-sumi">
                    Status verifikasi jelas
                  </p>
                  <p className="text-sm leading-relaxed text-sumi-muted">
                    Dokumen ijazah dan sertifikat penyedia ditinjau admin
                    sebelum lencana Terverifikasi tampil.
                  </p>
                </div>
              </li>
              <li className="flex gap-3.5 py-4">
                <CalendarClock
                  className="mt-0.5 h-5 w-5 shrink-0 text-sumi"
                  aria-hidden="true"
                />
                <div className="space-y-0.5">
                  <p className="text-sm font-semibold text-sumi">
                    Jadwal dan sisa kursi akurat
                  </p>
                  <p className="text-sm leading-relaxed text-sumi-muted">
                    Lihat ketersediaan kelas grup maupun slot privat langsung
                    sebelum mendaftar atau mencoba trial.
                  </p>
                </div>
              </li>
              <li className="flex gap-3.5 pt-4">
                <ClipboardList
                  className="mt-0.5 h-5 w-5 shrink-0 text-terracotta-ink"
                  aria-hidden="true"
                />
                <div className="space-y-0.5">
                  <p className="text-sm font-semibold text-sumi">
                    Catatan tiap pertemuan
                  </p>
                  <p className="text-sm leading-relaxed text-sumi-muted">
                    Tutor mencatat kehadiran dan materi yang dipelajari anak
                    pada setiap sesi selesai.
                  </p>
                </div>
              </li>
            </ul>
          </aside>
        </div>
      </section>

      {/* Featured providers from live API */}
      <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6 md:py-16">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-1">
            <h2 className="font-serif text-2xl font-semibold text-sumi sm:text-3xl">
              Pilihan tempat les aktif
            </h2>
            <p className="text-sm text-sumi-muted sm:text-base">
              Daftar langsung dari penyedia yang sudah mempublikasikan program
              di Terakoya.
            </p>
          </div>
          <Link
            href="/explore"
            className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-sand-border bg-warm px-4 text-sm font-semibold text-sumi hover:bg-sand sm:shrink-0"
          >
            Semua Tempat Les
          </Link>
        </div>

        <div className="mt-8">
          {loading ? (
            <LoadingState label="Memuat daftar tempat les..." />
          ) : error ? (
            <ErrorState message={error} onRetry={fetchFeatured} />
          ) : providers.length === 0 ? (
            <EmptyState
              title="Belum ada tempat les dipublikasikan"
              description="Saat ini belum ada penyedia les yang aktif tampil. Anda dapat mendaftarkan tempat les Anda sekarang."
              action={
                <Link
                  href="/register?role=PROVIDER_OWNER"
                  className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-terracotta px-5 text-sm font-semibold text-warm hover:bg-terracotta-dark"
                >
                  Daftarkan Tempat Les
                </Link>
              }
            />
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {providers.map((provider) => (
                <ProviderCard key={provider.id} provider={provider} />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Value split for Parents vs Providers */}
      <section className="border-t border-sand-line bg-warm">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-2 md:gap-0 md:py-16">
          <div className="space-y-4 md:border-r md:border-sand-line md:pr-10">
            <h2 className="font-serif text-2xl font-semibold text-sumi">
              Untuk orang tua dan wali
            </h2>
            <p className="text-sm leading-relaxed text-sumi-muted sm:text-base">
              Pilih bimbingan belajar berdasarkan lokasi kecamatan, jenjang
              anak, dan biaya per paket tanpa harus bertanya satu per satu lewat
              pesan panjang.
            </p>
            <ul className="space-y-2.5 text-sm text-sumi">
              <li>Filter berdasarkan kota, kecamatan, mata pelajaran, dan jenjang.</li>
              <li>Simpan profil beberapa anak dalam satu akun orang tua.</li>
              <li>Pantau tagihan, bukti pembayaran, dan laporan belajar tiap sesi.</li>
            </ul>
            <div className="pt-2">
              <Link
                href="/register"
                className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-sumi px-5 text-sm font-semibold text-warm hover:bg-sumi-soft"
              >
                Buat Akun Orang Tua
              </Link>
            </div>
          </div>

          <div className="space-y-4 border-t border-sand-line pt-8 md:border-t-0 md:pl-10 md:pt-0">
            <h2 className="font-serif text-2xl font-semibold text-sumi">
              Untuk guru dan pemilik les lokal
            </h2>
            <p className="text-sm leading-relaxed text-sumi-muted sm:text-base">
              Bangun halaman profil publik yang rapi untuk dibagikan langsung ke
              grup WhatsApp orang tua, sekaligus kelola jadwal dan pencatatan
              pembayaran dengan tertib.
            </p>
            <ul className="space-y-2.5 text-sm text-sumi">
              <li>Tautan profil publik siap bagikan dengan rincian program lengkap.</li>
              <li>Dukungan kelas grup berkapasitas dan privat 1-on-1 tanpa bentrok.</li>
              <li>Pendaftaran tutor tambahan, verifikasi dokumen, dan ringkasan saldo.</li>
            </ul>
            <div className="pt-2">
              <Link
                href="/register?role=PROVIDER_OWNER"
                className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-sand-border bg-warm px-5 text-sm font-semibold text-sumi hover:bg-sand"
              >
                Daftarkan Tempat Les
              </Link>
            </div>
          </div>
        </div>
      </section>
    </AppShell>
  );
}
