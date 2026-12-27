"use client";

import React from "react";
import { CheckCircle2, Printer } from "lucide-react";
import { TerakoyaLogo } from "@/components/brand/TerakoyaLogo";
import { Badge, Button, Card } from "@/components/ui";
import {
  EDUCATION_LEVEL_LABELS,
  PROGRAM_TYPE_LABELS,
  formatDateTimeWib,
  formatIdr,
  getPaymentMethodLabel,
} from "@/lib/labels";
import type { InvoiceDetail } from "@/lib/types";

export function ReceiptView({ invoice }: { invoice: InvoiceDetail }) {
  const receipt = invoice.receipt;
  if (!receipt) return null;

  const handlePrint = () => {
    window.print();
  };

  return (
    <Card
      padding="lg"
      className="space-y-6 border-matcha/30 bg-warm print:rounded-none print:border-sumi/20 print:p-6"
    >
      <div className="flex flex-col gap-4 border-b border-sand-line pb-5 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-3">
          <TerakoyaLogo variant="full" />
          <div className="space-y-1">
            <Badge tone="matcha">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              Kwitansi Resmi Pembayaran
            </Badge>
            <h2 className="font-serif text-2xl font-semibold text-sumi">
              {receipt.receiptNumber}
            </h2>
            <p className="text-xs text-sumi-stone">
              Nomor Tagihan: {invoice.invoiceNumber}
            </p>
          </div>
        </div>

        <div className="flex flex-col items-start gap-2 sm:items-end print:hidden">
          <Button variant="outline" size="md" onClick={handlePrint}>
            <Printer className="h-4 w-4" aria-hidden="true" />
            <span>Cetak Kwitansi</span>
          </Button>
        </div>
      </div>

      <div className="grid gap-4 rounded-xl bg-matcha-tint/60 p-4 sm:grid-cols-2 sm:p-5 print:bg-sand/40">
        <div className="space-y-1">
          <p className="text-xs font-semibold text-matcha-ink">Total Dibayar</p>
          <p className="font-serif text-3xl font-bold text-sumi tabular-nums">
            {formatIdr(receipt.amount)}
          </p>
        </div>
        <div className="space-y-1 sm:text-right">
          <p className="text-xs font-semibold text-matcha-ink">
            Metode Pembayaran
          </p>
          <p className="text-base font-semibold text-sumi">
            {getPaymentMethodLabel(receipt.paymentMethod)}
          </p>
          <p className="text-xs text-sumi-muted">
            Diterbitkan {formatDateTimeWib(receipt.issuedAt)}
          </p>
        </div>
      </div>

      <dl className="grid gap-4 text-sm sm:grid-cols-2">
        <div className="space-y-1 border-b border-sand-line/70 pb-3">
          <dt className="text-xs font-semibold text-sumi-stone">Nama Murid</dt>
          <dd className="font-semibold text-sumi">
            {invoice.enrollment.child.fullName}
          </dd>
          <dd className="text-xs text-sumi-muted">
            Jenjang {EDUCATION_LEVEL_LABELS[invoice.enrollment.child.level]}
          </dd>
        </div>

        <div className="space-y-1 border-b border-sand-line/70 pb-3">
          <dt className="text-xs font-semibold text-sumi-stone">Penyedia Les</dt>
          <dd className="font-semibold text-sumi">{invoice.provider.name}</dd>
          <dd className="text-xs text-sumi-muted">
            {invoice.provider.district}, {invoice.provider.city}
          </dd>
        </div>

        <div className="space-y-1 border-b border-sand-line/70 pb-3">
          <dt className="text-xs font-semibold text-sumi-stone">Program</dt>
          <dd className="font-semibold text-sumi">
            {invoice.enrollment.program.title}
          </dd>
          <dd className="text-xs text-sumi-muted">
            {PROGRAM_TYPE_LABELS[invoice.enrollment.program.type]},{" "}
            {invoice.enrollment.isTrial
              ? "Sesi Trial (1 sesi)"
              : `${invoice.enrollment.totalSessions} sesi`}
          </dd>
        </div>

        <div className="space-y-1 border-b border-sand-line/70 pb-3">
          <dt className="text-xs font-semibold text-sumi-stone">Pengajar</dt>
          <dd className="font-semibold text-sumi">
            {invoice.enrollment.program.tutor.displayName}
          </dd>
          <dd className="text-xs text-sumi-muted">
            Durasi {invoice.enrollment.program.durationMinutes} menit per sesi
          </dd>
        </div>
      </dl>

      {receipt.notes ? (
        <div className="rounded-lg bg-sand/60 px-4 py-3 text-xs leading-relaxed text-sumi-muted">
          <span className="font-semibold text-sumi">Catatan: </span>
          {receipt.notes}
        </div>
      ) : null}

      <p className="text-xs text-sumi-stone">
        Kwitansi ini merupakan bukti pembayaran sah yang diterbitkan secara
        elektronik oleh Terakoya.
      </p>
    </Card>
  );
}
