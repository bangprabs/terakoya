"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { RoleGuard } from "@/components/layout/RoleGuard";
import { CheckoutPanel } from "@/components/payment/CheckoutPanel";
import { ReceiptView } from "@/components/payment/ReceiptView";
import {
  Card,
  ErrorState,
  LoadingState,
  StatusBadge,
} from "@/components/ui";
import { ApiClientError, apiClient } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import {
  formatDateTimeWib,
  formatIdr,
  getPaymentMethodLabel,
} from "@/lib/labels";
import type { InvoiceDetail } from "@/lib/types";

function InvoiceDetailContent({ invoiceId }: { invoiceId: string }) {
  const { user } = useAuth();
  const [invoice, setInvoice] = useState<InvoiceDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadInvoice = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiClient.get<InvoiceDetail>(
        `/invoices/${encodeURIComponent(invoiceId)}`
      );
      setInvoice(data);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal memuat detail tagihan."
      );
    } finally {
      setLoading(false);
    }
  }, [invoiceId]);

  useEffect(() => {
    loadInvoice();
  }, [loadInvoice]);

  if (loading) {
    return <LoadingState label="Memuat detail tagihan..." />;
  }

  if (error || !invoice) {
    return (
      <ErrorState
        message={error ?? "Tagihan tidak ditemukan."}
        onRetry={loadInvoice}
      />
    );
  }

  if (user?.role === "PARENT") {
    return (
      <CheckoutPanel
        invoice={invoice}
        onInvoiceUpdated={(next) => setInvoice(next)}
      />
    );
  }

  // Read-only summary / receipt view for PROVIDER_OWNER or PLATFORM_ADMIN
  if (invoice.status === "PAID" && invoice.receipt) {
    return <ReceiptView invoice={invoice} />;
  }

  return (
    <Card padding="lg" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <StatusBadge status={invoice.status} domain="invoice" />
        <span className="text-xs text-sumi-stone">
          Jatuh tempo {formatDateTimeWib(invoice.expiresAt)}
        </span>
      </div>
      <h1 className="font-serif text-2xl font-semibold text-sumi">
        Tagihan {invoice.invoiceNumber}
      </h1>
      <p className="font-serif text-3xl font-bold text-sumi tabular-nums">
        {formatIdr(invoice.amount)}
      </p>
      <p className="text-sm text-sumi-muted">
        Program {invoice.enrollment.program.title} untuk{" "}
        {invoice.enrollment.child.fullName}. Metode:{" "}
        {getPaymentMethodLabel(invoice.paymentMethod)}.
      </p>
    </Card>
  );
}

export default function InvoiceDetailPage() {
  const params = useParams<{ id: string }>();
  const { user } = useAuth();
  const invoiceId = typeof params?.id === "string" ? params.id : "";

  const shellMode =
    user?.role === "PROVIDER_OWNER"
      ? "provider"
      : user?.role === "PLATFORM_ADMIN"
        ? "admin"
        : "parent";

  const backHref =
    user?.role === "PROVIDER_OWNER"
      ? "/provider/enrollments?tab=payments"
      : user?.role === "PLATFORM_ADMIN"
        ? "/admin"
        : "/parent/invoices";

  const backLabel =
    user?.role === "PROVIDER_OWNER"
      ? "Kembali ke Verifikasi Pembayaran"
      : user?.role === "PLATFORM_ADMIN"
        ? "Kembali ke Dashboard Admin"
        : "Kembali ke Daftar Tagihan";

  return (
    <AppShell mode={shellMode}>
      <RoleGuard allowedRoles={["PARENT", "PROVIDER_OWNER", "PLATFORM_ADMIN"]}>
        <div className="mx-auto max-w-4xl space-y-5 px-4 py-6 sm:px-6 md:py-10">
          <Link
            href={backHref}
            className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-sumi-muted hover:text-sumi print:hidden"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>{backLabel}</span>
          </Link>

          <InvoiceDetailContent invoiceId={invoiceId} />
        </div>
      </RoleGuard>
    </AppShell>
  );
}
