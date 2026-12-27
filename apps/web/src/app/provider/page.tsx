"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  Check,
  Copy,
  ExternalLink,
  Share2,
  ShieldCheck,
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { RoleGuard } from "@/components/layout/RoleGuard";
import {
  Badge,
  Button,
  Card,
  ErrorState,
  LoadingState,
  StatusBadge,
} from "@/components/ui";
import { ApiClientError, apiClient } from "@/lib/api-client";
import { formatIdr } from "@/lib/labels";
import { buildWhatsAppShareUrl } from "@/lib/whatsapp";
import type {
  EnrollmentItem,
  InvoiceListItem,
  ProviderFinanceSummary,
  ProviderProfile,
} from "@/lib/types";

function ProviderOverviewContent() {
  const [profile, setProfile] = useState<ProviderProfile | null>(null);
  const [finance, setFinance] = useState<ProviderFinanceSummary | null>(null);
  const [activeEnrollmentsCount, setActiveEnrollmentsCount] = useState(0);
  const [pendingPaymentsCount, setPendingPaymentsCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [origin, setOrigin] = useState("https://terakoya.id");

  useEffect(() => {
    if (typeof window !== "undefined") {
      setOrigin(window.location.origin);
    }
  }, []);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [profileRes, financeRes, enrollmentsRes, invoicesRes] =
        await Promise.all([
          apiClient.get<ProviderProfile>("/provider/profile"),
          apiClient.get<ProviderFinanceSummary>("/provider/finance/summary"),
          apiClient.getPaginated<EnrollmentItem[]>("/enrollments", {
            query: { status: "ACTIVE", page: 1, limit: 1 },
          }),
          apiClient.getPaginated<InvoiceListItem[]>("/invoices", {
            query: { status: "AWAITING_VERIFICATION", page: 1, limit: 1 },
          }),
        ]);
      setProfile(profileRes);
      setFinance(financeRes);
      setActiveEnrollmentsCount(
        enrollmentsRes.meta?.total ?? enrollmentsRes.items.length
      );
      setPendingPaymentsCount(
        invoicesRes.meta?.total ?? invoicesRes.items.length
      );
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal memuat ringkasan tempat les."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <LoadingState label="Memuat ringkasan tempat les..." />
      </div>
    );
  }

  if (error || !profile || !finance) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <ErrorState
          message={error ?? "Data tempat les tidak tersedia."}
          onRetry={loadDashboard}
        />
      </div>
    );
  }

  const publicUrl = `${origin}/p/${encodeURIComponent(profile.slug)}`;
  const waShareUrl = buildWhatsAppShareUrl(profile.name, profile.slug, origin);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 md:py-10">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge
              status={profile.verificationStatus}
              domain="verification"
            />
            <Badge tone={profile.isPublished ? "matcha" : "neutral"}>
              {profile.isPublished ? "Tayang Publik" : "Draft (Belum Tayang)"}
            </Badge>
          </div>
          <h1 className="font-serif text-3xl font-semibold text-sumi">
            {profile.name}
          </h1>
          <p className="text-sm text-sumi-muted">
            {profile.district}, {profile.city}
          </p>
        </div>

        <Link
          href="/tutor"
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-sumi px-5 text-sm font-semibold text-warm hover:bg-sumi-soft"
        >
          <CalendarClock className="h-4 w-4" aria-hidden="true" />
          Jadwal Mengajar Saya
        </Link>
      </div>

      {/* Verification banner */}
      {profile.verificationStatus !== "VERIFIED" ? (
        <Card className="flex flex-col gap-4 border-amberink/30 bg-amberink-tint sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3 text-amberink">
            {profile.verificationStatus === "REJECTED" ? (
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            ) : (
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            )}
            <div className="space-y-1">
              <p className="text-sm font-semibold">
                {profile.verificationStatus === "PENDING_VERIFICATION"
                  ? "Dokumen verifikasi sedang ditinjau tim admin"
                  : profile.verificationStatus === "REJECTED"
                    ? "Pengajuan verifikasi perlu diperbaiki"
                    : "Lengkapi verifikasi untuk membuka penarikan dana online"}
              </p>
              <p className="text-xs leading-relaxed">
                {profile.verificationStatus === "REJECTED" &&
                profile.rejectionReason
                  ? `Catatan admin: ${profile.rejectionReason}`
                  : "Profil yang terverifikasi mendapatkan lencana kepercayaan di direktori dan dapat menarik saldo transaksi online."}
              </p>
            </div>
          </div>
          <Link
            href="/provider/profile#verifikasi"
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-lg bg-sumi px-4 text-sm font-semibold text-warm hover:bg-sumi-soft"
          >
            Kelola Verifikasi
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </Card>
      ) : null}

      {/* KPI Grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="space-y-1">
          <p className="text-xs font-semibold text-sumi-stone">Saldo Tersedia</p>
          <p className="font-serif text-3xl font-bold text-matcha-ink tabular-nums">
            {formatIdr(finance.availableBalance)}
          </p>
          <Link
            href="/provider/finance"
            className="inline-flex min-h-[44px] items-center gap-1 text-xs font-semibold text-terracotta-ink hover:underline"
          >
            Lihat Saldo & Payout
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </Card>

        <Card className="space-y-1">
          <p className="text-xs font-semibold text-sumi-stone">
            Menunggu Pencairan
          </p>
          <p className="font-serif text-3xl font-bold text-amberink tabular-nums">
            {formatIdr(finance.pendingPayout)}
          </p>
          <p className="text-xs text-sumi-muted">Pengajuan payout aktif</p>
        </Card>

        <Card className="space-y-1">
          <p className="text-xs font-semibold text-sumi-stone">
            Pemasukan Online & Lokal
          </p>
          <p className="font-serif text-2xl font-bold text-sumi tabular-nums">
            {formatIdr(finance.totalOnlineRevenue + finance.totalOfflineRevenue)}
          </p>
          <p className="text-xs text-sumi-muted">
            Online {formatIdr(finance.totalOnlineRevenue)}, lokal{" "}
            {formatIdr(finance.totalOfflineRevenue)}
          </p>
        </Card>

        <Card className="space-y-1">
          <p className="text-xs font-semibold text-sumi-stone">
            Pendaftaran Aktif
          </p>
          <p className="font-serif text-3xl font-bold text-sumi tabular-nums">
            {activeEnrollmentsCount}
          </p>
          <Link
            href="/provider/enrollments?tab=payments"
            className="inline-flex min-h-[44px] items-center gap-1 text-xs font-semibold text-terracotta-ink hover:underline"
          >
            {pendingPaymentsCount} pembayaran lokal menunggu
          </Link>
        </Card>
      </div>

      {/* Shareable profile link */}
      <Card className="space-y-4">
        <div className="space-y-1">
          <h2 className="font-serif text-xl font-semibold text-sumi">
            Bagikan Profil Tempat Les
          </h2>
          <p className="text-sm text-sumi-muted">
            Kirim tautan ini ke grup WhatsApp orang tua atau media sosial agar
            wali murid dapat melihat program dan mendaftar langsung.
          </p>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1 rounded-lg border border-sand-line bg-sand/50 px-3.5 py-3">
            <p className="truncate text-sm font-medium text-sumi">
              {publicUrl}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={handleCopyLink}>
              {copied ? (
                <>
                  <Check className="h-4 w-4 text-matcha-ink" aria-hidden="true" />
                  Disalin
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  Salin Tautan
                </>
              )}
            </Button>
            <a
              href={waShareUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-matcha px-4 text-sm font-semibold text-warm hover:bg-matcha-ink"
            >
              <Share2 className="h-4 w-4" aria-hidden="true" />
              Bagikan ke WhatsApp
            </a>
            <Link
              href={`/p/${encodeURIComponent(profile.slug)}`}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-sand-border bg-warm px-4 text-sm font-semibold text-sumi hover:bg-sand"
            >
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
              Pratinjau
            </Link>
          </div>
        </div>
      </Card>

      {/* Quick actions */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Link
          href="/provider/programs"
          className="rounded-xl border border-sand-line bg-warm p-5 transition-colors hover:bg-sand/50"
        >
          <p className="font-serif text-lg font-semibold text-sumi">
            Kelola Program
          </p>
          <p className="mt-1 text-xs text-sumi-muted">
            Atur kelas grup, paket privat, dan jam ketersediaan tutor.
          </p>
        </Link>
        <Link
          href="/provider/enrollments"
          className="rounded-xl border border-sand-line bg-warm p-5 transition-colors hover:bg-sand/50"
        >
          <p className="font-serif text-lg font-semibold text-sumi">
            Pendaftaran & Bayar
          </p>
          <p className="mt-1 text-xs text-sumi-muted">
            Verifikasi transfer manual, konfirmasi tunai, dan kelola murid.
          </p>
        </Link>
        <Link
          href="/provider/tutors"
          className="rounded-xl border border-sand-line bg-warm p-5 transition-colors hover:bg-sand/50"
        >
          <p className="font-serif text-lg font-semibold text-sumi">
            Tim Tutor
          </p>
          <p className="mt-1 text-xs text-sumi-muted">
            Tambah akun pengajar dan atur izin pengelolaan jadwal.
          </p>
        </Link>
        <Link
          href="/provider/profile"
          className="rounded-xl border border-sand-line bg-warm p-5 transition-colors hover:bg-sand/50"
        >
          <p className="font-serif text-lg font-semibold text-sumi">
            Profil & Verifikasi
          </p>
          <p className="mt-1 text-xs text-sumi-muted">
            Perbarui foto tempat les, rekening bank, dan dokumen kredensial.
          </p>
        </Link>
      </div>
    </div>
  );
}

export default function ProviderOverviewPage() {
  return (
    <AppShell mode="provider">
      <RoleGuard allowedRoles={["PROVIDER_OWNER"]}>
        <ProviderOverviewContent />
      </RoleGuard>
    </AppShell>
  );
}
