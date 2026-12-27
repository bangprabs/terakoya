"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Clock, FileText } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { RoleGuard } from "@/components/layout/RoleGuard";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  StatusBadge,
} from "@/components/ui";
import { ApiClientError, apiClient } from "@/lib/api-client";
import {
  INVOICE_STATUS_LABELS,
  formatCountdownLabel,
  formatDateTimeWib,
  formatIdr,
  getPaymentMethodLabel,
} from "@/lib/labels";
import type { InvoiceListItem, InvoiceStatus, PaginationMeta } from "@/lib/types";

const PAGE_LIMIT = 20;

const STATUS_FILTERS: Array<{ value: "" | InvoiceStatus; label: string }> = [
  { value: "", label: "Semua" },
  { value: "UNPAID", label: INVOICE_STATUS_LABELS.UNPAID },
  {
    value: "AWAITING_VERIFICATION",
    label: INVOICE_STATUS_LABELS.AWAITING_VERIFICATION,
  },
  { value: "PAID", label: INVOICE_STATUS_LABELS.PAID },
  { value: "EXPIRED", label: INVOICE_STATUS_LABELS.EXPIRED },
  { value: "CANCELLED", label: INVOICE_STATUS_LABELS.CANCELLED },
  { value: "REFUNDED", label: INVOICE_STATUS_LABELS.REFUNDED },
];

function ParentInvoicesContent() {
  const [statusFilter, setStatusFilter] = useState<"" | InvoiceStatus>("");
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [invoices, setInvoices] = useState<InvoiceListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 10000);
    return () => window.clearInterval(timer);
  }, []);

  const loadInvoices = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { items, meta: pageMeta } =
        await apiClient.getPaginated<InvoiceListItem[]>("/invoices", {
          query: {
            page,
            limit: PAGE_LIMIT,
            ...(statusFilter ? { status: statusFilter } : {}),
          },
        });
      setInvoices(items);
      setMeta(
        pageMeta ?? { page, limit: PAGE_LIMIT, total: items.length }
      );
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal memuat daftar tagihan."
      );
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter]);

  useEffect(() => {
    loadInvoices();
  }, [loadInvoices]);

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6 md:py-10">
      <div className="space-y-1">
        <h1 className="font-serif text-3xl font-semibold text-sumi">
          Tagihan & Kwitansi
        </h1>
        <p className="text-sm text-sumi-muted">
          Pantau batas waktu pembayaran, lanjutkan checkout, dan cetak kwitansi
          resmi untuk kelas anak Anda.
        </p>
      </div>

      {/* Status filter pills */}
      <div
        role="group"
        aria-label="Filter status tagihan"
        className="flex flex-wrap gap-2"
      >
        {STATUS_FILTERS.map((opt) => {
          const active = statusFilter === opt.value;
          return (
            <button
              key={opt.value || "ALL"}
              type="button"
              onClick={() => {
                setStatusFilter(opt.value);
                setPage(1);
              }}
              className={`min-h-[44px] rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors ${
                active
                  ? "border-sumi bg-sumi text-warm"
                  : "border-sand-border bg-warm text-sumi hover:bg-sand"
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <LoadingState label="Memuat daftar tagihan..." />
      ) : error ? (
        <ErrorState message={error} onRetry={loadInvoices} />
      ) : invoices.length === 0 ? (
        <EmptyState
          title="Belum ada tagihan pada filter ini"
          description={
            statusFilter
              ? "Coba pilih filter status lain atau lihat seluruh tagihan."
              : "Tagihan akan muncul otomatis setelah Anda mendaftarkan anak ke sebuah program les."
          }
          action={
            statusFilter ? (
              <button
                type="button"
                onClick={() => {
                  setStatusFilter("");
                  setPage(1);
                }}
                className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-sand-border bg-warm px-4 text-sm font-semibold text-sumi hover:bg-sand"
              >
                Tampilkan Semua Tagihan
              </button>
            ) : (
              <Link
                href="/explore"
                className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-terracotta px-5 text-sm font-semibold text-warm hover:bg-terracotta-dark"
              >
                Cari Tempat Les
              </Link>
            )
          }
        />
      ) : (
        <ul className="space-y-3.5">
          {invoices.map((inv) => {
            const showCountdown =
              inv.status === "UNPAID" || inv.status === "AWAITING_VERIFICATION";
            const countdown = showCountdown
              ? formatCountdownLabel(inv.expiresAt, nowMs)
              : null;

            return (
              <li key={inv.id}>
                <Card className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={inv.status} domain="invoice" />
                      {inv.enrollment.isTrial ? (
                        <Badge tone="neutral">Trial</Badge>
                      ) : null}
                      {inv.receipt ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-matcha-ink">
                          <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                          {inv.receipt.receiptNumber}
                        </span>
                      ) : null}
                    </div>

                    <h2 className="font-serif text-xl font-semibold text-sumi">
                      {inv.enrollment.program.title}
                    </h2>

                    <p className="text-sm text-sumi-muted">
                      {inv.invoiceNumber}, {inv.enrollment.child.fullName} di{" "}
                      {inv.provider.name}
                    </p>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-sumi-stone">
                      <span>
                        Metode: {getPaymentMethodLabel(inv.paymentMethod)}
                      </span>
                      {showCountdown && countdown ? (
                        <span className="inline-flex items-center gap-1 font-medium text-amberink">
                          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                          {countdown.expired
                            ? "Melewati batas waktu"
                            : `Sisa ${countdown.label}`}
                        </span>
                      ) : inv.paidAt ? (
                        <span>Dibayar {formatDateTimeWib(inv.paidAt)}</span>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex flex-col items-start gap-2.5 sm:items-end">
                    <p className="font-serif text-2xl font-bold text-sumi tabular-nums">
                      {formatIdr(inv.amount)}
                    </p>
                    <Link
                      href={`/invoices/${inv.id}`}
                      className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg px-4 text-sm font-semibold transition-colors ${
                        inv.status === "UNPAID"
                          ? "bg-terracotta text-warm hover:bg-terracotta-dark"
                          : "border border-sand-border bg-warm text-sumi hover:bg-sand"
                      }`}
                    >
                      <span>
                        {inv.status === "UNPAID"
                          ? "Bayar Sekarang"
                          : inv.status === "PAID"
                            ? "Lihat Kwitansi"
                            : "Lihat Detail"}
                      </span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      {!loading && !error && meta && meta.total > meta.limit ? (
        <nav
          aria-label="Navigasi halaman tagihan"
          className="flex flex-wrap items-center justify-between gap-3 border-t border-sand-line pt-4"
        >
          <p className="text-xs text-sumi-stone">
            Halaman {meta.page} dari {Math.max(1, Math.ceil(meta.total / meta.limit))}{" "}
            ({meta.total} tagihan)
          </p>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Sebelumnya
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= Math.ceil(meta.total / meta.limit)}
              onClick={() => setPage((p) => p + 1)}
            >
              Berikutnya
            </Button>
          </div>
        </nav>
      ) : null}
    </div>
  );
}

export default function ParentInvoicesPage() {
  return (
    <AppShell mode="parent">
      <RoleGuard allowedRoles={["PARENT"]}>
        <ParentInvoicesContent />
      </RoleGuard>
    </AppShell>
  );
}
