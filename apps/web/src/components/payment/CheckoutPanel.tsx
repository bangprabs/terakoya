"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Banknote,
  Building2,
  Check,
  Clock,
  Copy,
  Eye,
  QrCode,
  Smartphone,
  Upload,
  Wallet,
} from "lucide-react";
import { Badge, Button, Card, StatusBadge } from "@/components/ui";
import { ApiClientError, apiClient, getStoredTokens, getApiOrigin } from "@/lib/api-client";
import {
  EDUCATION_LEVEL_LABELS,
  PROGRAM_TYPE_LABELS,
  formatCountdownLabel,
  formatDateTimeWib,
  formatIdr,
  getPaymentMethodLabel,
} from "@/lib/labels";
import type {
  InvoiceDetail,
  PaymentMethod,
  SandboxSimulateResult,
} from "@/lib/types";
import { ReceiptView } from "./ReceiptView";
import {
  SandboxSimulatorCard,
  type SandboxOutcome,
} from "./SandboxSimulatorCard";

type PaymentRail = "VA" | "QRIS" | "EWALLET" | "LOKAL";

const VA_OPTIONS: Array<{ value: PaymentMethod; label: string }> = [
  { value: "VA_BCA", label: "BCA" },
  { value: "VA_BRI", label: "BRI" },
  { value: "VA_BNI", label: "BNI" },
  { value: "VA_MANDIRI", label: "Mandiri" },
];

const EWALLET_OPTIONS: Array<{ value: PaymentMethod; label: string }> = [
  { value: "EWALLET_GOPAY", label: "GoPay" },
  { value: "EWALLET_DANA", label: "DANA" },
  { value: "EWALLET_OVO", label: "OVO" },
  { value: "EWALLET_SHOPEEPAY", label: "ShopeePay" },
];

const ONLINE_METHODS = new Set<string>([
  "VA_BCA",
  "VA_BRI",
  "VA_BNI",
  "VA_MANDIRI",
  "QRIS",
  "EWALLET_GOPAY",
  "EWALLET_DANA",
  "EWALLET_OVO",
  "EWALLET_SHOPEEPAY",
]);

function getInitialRail(method: string | null): PaymentRail {
  if (!method) return "VA";
  if (method.startsWith("VA_")) return "VA";
  if (method === "QRIS") return "QRIS";
  if (method.startsWith("EWALLET_")) return "EWALLET";
  return "LOKAL";
}

function CopyButton({ value, label = "Salin" }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = value;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <Button variant="outline" size="sm" onClick={handleCopy}>
      {copied ? (
        <>
          <Check className="h-4 w-4 text-matcha" aria-hidden="true" />
          <span>Disalin</span>
        </>
      ) : (
        <>
          <Copy className="h-4 w-4" aria-hidden="true" />
          <span>{label}</span>
        </>
      )}
    </Button>
  );
}

function ProofPreviewButton({ transferProofUrl }: { transferProofUrl: string }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewType, setPreviewType] = useState<string>("");

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  const handleOpen = async () => {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const tokens = getStoredTokens();
      const url = /^https?:\/\//i.test(transferProofUrl)
        ? transferProofUrl
        : `${getApiOrigin()}${transferProofUrl.startsWith("/") ? "" : "/"}${transferProofUrl}`;
      const res = await fetch(url, {
        headers: tokens?.accessToken
          ? { Authorization: `Bearer ${tokens.accessToken}` }
          : {},
      });
      if (!res.ok) {
        throw new Error("Gagal membuka bukti transfer.");
      }
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      setPreviewType(blob.type);
      setPreviewUrl(objectUrl);
    } catch {
      setError("Bukti transfer tidak dapat dimuat saat ini.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-3">
      <Button variant="outline" size="sm" onClick={handleOpen} loading={loading}>
        <Eye className="h-4 w-4" aria-hidden="true" />
        <span>{previewUrl ? "Tutup Pratinjau Bukti" : "Lihat Bukti Transfer"}</span>
      </Button>
      {error ? <p className="text-xs text-danger">{error}</p> : null}
      {previewUrl ? (
        previewType.includes("pdf") ? (
          <a
            href={previewUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] items-center rounded-lg border border-sand-border bg-warm px-4 text-sm font-semibold text-terracotta-ink hover:underline"
          >
            Buka Dokumen PDF Bukti Transfer
          </a>
        ) : (
          <img
            src={previewUrl}
            alt="Bukti transfer yang diunggah"
            width={640}
            height={480}
            className="max-h-96 w-auto rounded-lg border border-sand-line object-contain"
          />
        )
      ) : null}
    </div>
  );
}

export function CheckoutPanel({
  invoice,
  onInvoiceUpdated,
}: {
  invoice: InvoiceDetail;
  onInvoiceUpdated: (next: InvoiceDetail) => void;
}) {
  const [activeRail, setActiveRail] = useState<PaymentRail>(() =>
    getInitialRail(invoice.paymentMethod)
  );
  const [localMethod, setLocalMethod] = useState<"MANUAL_TRANSFER" | "CASH_ON_SITE">(
    invoice.paymentMethod === "CASH_ON_SITE" ? "CASH_ON_SITE" : "MANUAL_TRANSFER"
  );
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [simError, setSimError] = useState<string | null>(null);
  const [simFeedback, setSimFeedback] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (invoice.status !== "UNPAID" && invoice.status !== "AWAITING_VERIFICATION") {
      return;
    }
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [invoice.status]);

  const countdown = formatCountdownLabel(invoice.expiresAt, nowMs);

  const handleSelectOnlineMethod = async (method: PaymentMethod) => {
    setSubmitting(true);
    setActionError(null);
    setSimError(null);
    setSimFeedback(null);
    try {
      const updated = await apiClient.post<InvoiceDetail>(
        `/invoices/${invoice.id}/pay`,
        { paymentMethod: method }
      );
      onInvoiceUpdated(updated);
    } catch (err) {
      setActionError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal menyiapkan instruksi pembayaran."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleManualTransferSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!proofFile) {
      setActionError("Pilih file bukti transfer (JPG, PNG, WEBP, atau PDF).");
      return;
    }
    setSubmitting(true);
    setActionError(null);
    try {
      const formData = new FormData();
      formData.append("paymentMethod", "MANUAL_TRANSFER");
      formData.append("file", proofFile);
      const updated = await apiClient.upload<InvoiceDetail>(
        `/invoices/${invoice.id}/pay`,
        formData
      );
      setProofFile(null);
      onInvoiceUpdated(updated);
    } catch (err) {
      setActionError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal mengunggah bukti transfer."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCashConfirm = async () => {
    setSubmitting(true);
    setActionError(null);
    try {
      const updated = await apiClient.post<InvoiceDetail>(
        `/invoices/${invoice.id}/pay`,
        { paymentMethod: "CASH_ON_SITE" }
      );
      onInvoiceUpdated(updated);
    } catch (err) {
      setActionError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal mengonfirmasi pembayaran tunai."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSimulate = async (outcome: SandboxOutcome) => {
    setSimulating(true);
    setSimError(null);
    setSimFeedback(null);
    try {
      const result = await apiClient.post<SandboxSimulateResult>(
        `/invoices/${invoice.id}/sandbox-simulate`,
        { outcome }
      );
      onInvoiceUpdated(result.invoice);
      if (outcome === "FAILED") {
        setSimFeedback(
          "Simulasi gagal dicatat. Tagihan tetap berstatus Belum Dibayar sehingga Anda dapat mencoba metode lain sebelum kedaluwarsa."
        );
      }
    } catch (err) {
      setSimError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal menjalankan simulasi sandbox."
      );
    } finally {
      setSimulating(false);
    }
  };

  const hasActiveOnlineCharge =
    invoice.status === "UNPAID" &&
    ONLINE_METHODS.has(invoice.paymentMethod ?? "") &&
    Boolean(invoice.externalReference || invoice.paymentInstructions);

  const instructions = invoice.paymentInstructions;
  const bankDetails = invoice.providerBankDetails;
  const hasBankAccount = Boolean(bankDetails?.bankAccountNumber?.trim());

  if (invoice.status === "PAID" && invoice.receipt) {
    return (
      <div className="space-y-6">
        <ReceiptView invoice={invoice} />
        <div className="flex flex-wrap gap-3 print:hidden">
          <Link
            href="/parent"
            className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-terracotta px-5 text-sm font-semibold text-warm hover:bg-terracotta-dark"
          >
            Lihat Jadwal & Pantauan Anak
          </Link>
          <Link
            href="/parent/bookings"
            className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-sand-border bg-warm px-5 text-sm font-semibold text-sumi hover:bg-sand"
          >
            Daftar Pendaftaran Saya
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Invoice header */}
      <Card padding="lg" className="space-y-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={invoice.status} domain="invoice" />
              {invoice.enrollment.isTrial ? (
                <Badge tone="neutral">Sesi Trial</Badge>
              ) : null}
            </div>
            <h1 className="font-serif text-2xl font-semibold text-sumi sm:text-3xl">
              Tagihan {invoice.invoiceNumber}
            </h1>
            <p className="text-sm text-sumi-muted">
              {invoice.enrollment.program.title} di{" "}
              <Link
                href={`/p/${invoice.provider.slug}`}
                className="font-semibold text-terracotta-ink hover:underline"
              >
                {invoice.provider.name}
              </Link>
            </p>
          </div>

          <div className="space-y-1 sm:text-right">
            <p className="text-xs font-semibold text-sumi-stone">
              Total Tagihan
            </p>
            <p className="font-serif text-3xl font-bold text-sumi tabular-nums">
              {formatIdr(invoice.amount)}
            </p>
            {invoice.status === "UNPAID" ||
            invoice.status === "AWAITING_VERIFICATION" ? (
              <p className="inline-flex items-center gap-1.5 text-xs font-medium text-amberink">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {countdown.expired
                    ? "Melewati batas waktu"
                    : `Batas waktu: ${countdown.label}`}
                </span>
              </p>
            ) : null}
          </div>
        </div>

        <dl className="grid gap-3 border-t border-sand-line pt-4 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-xs font-semibold text-sumi-stone">Anak</dt>
            <dd className="font-medium text-sumi">
              {invoice.enrollment.child.fullName} (
              {EDUCATION_LEVEL_LABELS[invoice.enrollment.child.level]})
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold text-sumi-stone">Program</dt>
            <dd className="font-medium text-sumi">
              {PROGRAM_TYPE_LABELS[invoice.enrollment.program.type]},{" "}
              {invoice.enrollment.isTrial
                ? "1 sesi trial"
                : `${invoice.enrollment.totalSessions} sesi`}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold text-sumi-stone">
              Jatuh Tempo
            </dt>
            <dd className="font-medium text-sumi">
              {formatDateTimeWib(invoice.expiresAt)}
            </dd>
          </div>
        </dl>
      </Card>

      {/* Rejection alert when previous manual transfer was rejected */}
      {invoice.status === "UNPAID" && invoice.rejectionReason ? (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-danger/35 bg-danger-tint p-4 text-sm"
        >
          <AlertCircle
            className="mt-0.5 h-5 w-5 shrink-0 text-danger"
            aria-hidden="true"
          />
          <div className="space-y-1">
            <p className="font-semibold text-danger">
              Bukti transfer sebelumnya ditolak
            </p>
            <p className="text-sumi">{invoice.rejectionReason}</p>
            <p className="text-xs text-sumi-muted">
              Silakan unggah ulang bukti transfer yang jelas atau pilih metode
              pembayaran lain di bawah ini.
            </p>
          </div>
        </div>
      ) : null}

      {/* AWAITING_VERIFICATION */}
      {invoice.status === "AWAITING_VERIFICATION" ? (
        <Card padding="lg" className="space-y-4 border-amberink/30 bg-amberink-tint/50">
          <h2 className="font-serif text-xl font-semibold text-sumi">
            Menunggu konfirmasi penyedia les
          </h2>
          <p className="text-sm leading-relaxed text-sumi">
            {invoice.paymentMethod === "CASH_ON_SITE"
              ? `Anda memilih pembayaran tunai di tempat untuk ${invoice.provider.name}. Selesaikan pembayaran langsung saat bertemu pengajar agar pendaftaran segera aktif.`
              : `Bukti transfer manual Anda untuk ${invoice.provider.name} sudah diterima. Penyedia les akan memverifikasi mutasi rekening dan mengaktifkan kelas anak Anda.`}
          </p>
          <p className="text-xs text-sumi-stone">
            Metode dipilih: {getPaymentMethodLabel(invoice.paymentMethod)}. Batas
            konfirmasi hingga {formatDateTimeWib(invoice.expiresAt)}.
          </p>

          {invoice.transferProofUrl ? (
            <ProofPreviewButton transferProofUrl={invoice.transferProofUrl} />
          ) : null}

          <div className="flex flex-wrap gap-3 pt-2">
            <Link
              href="/parent/invoices"
              className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-sand-border bg-warm px-4 text-sm font-semibold text-sumi hover:bg-sand"
            >
              Kembali ke Daftar Tagihan
            </Link>
            <Link
              href="/parent/bookings"
              className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-sumi px-4 text-sm font-semibold text-warm hover:bg-sumi-soft"
            >
              Lihat Status Pendaftaran
            </Link>
          </div>
        </Card>
      ) : null}

      {/* EXPIRED / CANCELLED / REFUNDED */}
      {invoice.status === "EXPIRED" ||
      invoice.status === "CANCELLED" ||
      invoice.status === "REFUNDED" ? (
        <Card padding="lg" className="space-y-4">
          <h2 className="font-serif text-xl font-semibold text-sumi">
            {invoice.status === "EXPIRED"
              ? "Tagihan sudah kedaluwarsa"
              : invoice.status === "REFUNDED"
                ? "Pembayaran telah dikembalikan"
                : "Tagihan telah dibatalkan"}
          </h2>
          <p className="text-sm leading-relaxed text-sumi-muted">
            {invoice.status === "EXPIRED"
              ? "Batas waktu pembayaran telah berakhir sehingga kursi atau slot jadwal telah dilepas kembali. Anda dapat mendaftar ulang jika jadwal masih tersedia."
              : invoice.status === "REFUNDED"
                ? `Dana sebesar ${formatIdr(invoice.amount)} telah diproses pengembaliannya.${invoice.refundReason ? ` Alasan: ${invoice.refundReason}` : ""}`
                : "Pendaftaran ini dibatalkan sehingga tidak ada tagihan yang perlu dibayar."}
          </p>
          {invoice.status === "REFUNDED" && invoice.refundReference ? (
            <p className="text-xs text-sumi-stone">
              Referensi refund: {invoice.refundReference}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-3">
            <Link
              href={`/p/${invoice.provider.slug}`}
              className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-terracotta px-5 text-sm font-semibold text-warm hover:bg-terracotta-dark"
            >
              Lihat Program di {invoice.provider.name}
            </Link>
            <Link
              href="/parent/invoices"
              className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-sand-border bg-warm px-5 text-sm font-semibold text-sumi hover:bg-sand"
            >
              Daftar Tagihan
            </Link>
          </div>
        </Card>
      ) : null}

      {/* UNPAID 4-Rail Hybrid Payment Selector */}
      {invoice.status === "UNPAID" ? (
        <>
          <Card padding="lg" className="space-y-5">
            <div className="space-y-1">
              <h2 className="font-serif text-xl font-semibold text-sumi">
                Pilih metode pembayaran
              </h2>
              <p className="text-sm text-sumi-muted">
                Tersedia pembayaran otomatis (Virtual Account, QRIS, E-Wallet)
                serta transfer manual dan bayar tunai di tempat.
              </p>
            </div>

            {actionError ? (
              <p
                role="alert"
                className="rounded-lg border border-danger/30 bg-danger-tint px-4 py-3 text-sm font-medium text-danger"
              >
                {actionError}
              </p>
            ) : null}

            {/* 4 Rail Tabs */}
            <div
              role="tablist"
              aria-label="Kategori metode pembayaran"
              className="grid grid-cols-2 gap-2 sm:grid-cols-4"
            >
              {(
                [
                  { id: "VA", label: "Virtual Account", Icon: Building2 },
                  { id: "QRIS", label: "QRIS", Icon: QrCode },
                  { id: "EWALLET", label: "E-Wallet", Icon: Smartphone },
                  { id: "LOKAL", label: "Ramah Lokal", Icon: Wallet },
                ] as const
              ).map(({ id, label, Icon }) => {
                const selected = activeRail === id;
                return (
                  <button
                    key={id}
                    role="tab"
                    type="button"
                    aria-selected={selected}
                    onClick={() => {
                      setActiveRail(id);
                      setActionError(null);
                    }}
                    className={`flex min-h-[48px] items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-semibold transition-colors ${
                      selected
                        ? "border-sumi bg-sumi text-warm"
                        : "border-sand-border bg-washi text-sumi hover:bg-sand"
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>

            {/* Rail 1: Virtual Account */}
            {activeRail === "VA" ? (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {VA_OPTIONS.map((opt) => {
                    const isCurrent = invoice.paymentMethod === opt.value;
                    return (
                      <Button
                        key={opt.value}
                        variant={isCurrent ? "secondary" : "outline"}
                        disabled={submitting}
                        onClick={() => handleSelectOnlineMethod(opt.value)}
                      >
                        {opt.label}
                      </Button>
                    );
                  })}
                </div>

                {instructions?.channel === "VIRTUAL_ACCOUNT" &&
                instructions.virtualAccountNumber ? (
                  <div className="space-y-3 rounded-xl border border-sand-line bg-sand/50 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <p className="text-xs font-semibold text-sumi-stone">
                          Virtual Account {instructions.bankName}
                        </p>
                        <p className="font-mono text-xl font-bold tracking-wide text-sumi tabular-nums sm:text-2xl">
                          {instructions.virtualAccountNumber}
                        </p>
                      </div>
                      <CopyButton
                        value={instructions.virtualAccountNumber}
                        label="Salin Nomor VA"
                      />
                    </div>
                    {Array.isArray(instructions.instructions) ? (
                      <ol className="list-decimal space-y-1 pl-5 text-sm text-sumi-muted">
                        {instructions.instructions.map((step, i) => (
                          <li key={i}>{step}</li>
                        ))}
                      </ol>
                    ) : null}
                  </div>
                ) : (
                  <p className="text-sm text-sumi-muted">
                    Pilih bank di atas untuk membuat nomor Virtual Account.
                  </p>
                )}
              </div>
            ) : null}

            {/* Rail 2: QRIS */}
            {activeRail === "QRIS" ? (
              <div className="space-y-4">
                <Button
                  variant="primary"
                  disabled={submitting}
                  loading={submitting}
                  onClick={() => handleSelectOnlineMethod("QRIS")}
                >
                  <QrCode className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {instructions?.channel === "QRIS"
                      ? "Buat Ulang Kode QRIS"
                      : "Tampilkan Kode QRIS"}
                  </span>
                </Button>

                {instructions?.channel === "QRIS" &&
                instructions.qrSvgDataUrl ? (
                  <div className="flex flex-col items-start gap-5 rounded-xl border border-sand-line bg-sand/40 p-5 sm:flex-row sm:items-center">
                    <div className="shrink-0 rounded-lg border border-sand-line bg-warm p-3">
                      <img
                        src={instructions.qrSvgDataUrl}
                        alt={`Kode QRIS untuk tagihan ${invoice.invoiceNumber}`}
                        width={220}
                        height={220}
                        className="h-48 w-48 object-contain sm:h-52 sm:w-52"
                      />
                    </div>
                    <div className="space-y-2.5">
                      <p className="text-sm font-semibold text-sumi">
                        Pindai kode QRIS sebesar {formatIdr(invoice.amount)}
                      </p>
                      {Array.isArray(instructions.instructions) ? (
                        <ol className="list-decimal space-y-1 pl-5 text-sm text-sumi-muted">
                          {instructions.instructions.map((step, i) => (
                            <li key={i}>{step}</li>
                          ))}
                        </ol>
                      ) : null}
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* Rail 3: E-Wallet */}
            {activeRail === "EWALLET" ? (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {EWALLET_OPTIONS.map((opt) => {
                    const isCurrent = invoice.paymentMethod === opt.value;
                    return (
                      <Button
                        key={opt.value}
                        variant={isCurrent ? "secondary" : "outline"}
                        disabled={submitting}
                        onClick={() => handleSelectOnlineMethod(opt.value)}
                      >
                        {opt.label}
                      </Button>
                    );
                  })}
                </div>

                {instructions?.channel === "EWALLET" ? (
                  <div className="space-y-3 rounded-xl border border-sand-line bg-sand/50 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <p className="text-xs font-semibold text-sumi-stone">
                          Pembayaran {instructions.walletProvider}
                        </p>
                        {instructions.checkoutReference ? (
                          <p className="font-mono text-base font-bold text-sumi break-all">
                            {instructions.checkoutReference}
                          </p>
                        ) : null}
                      </div>
                      {instructions.checkoutReference ? (
                        <CopyButton
                          value={instructions.checkoutReference}
                          label="Salin Kode"
                        />
                      ) : null}
                    </div>
                    {Array.isArray(instructions.instructions) ? (
                      <ol className="list-decimal space-y-1 pl-5 text-sm text-sumi-muted">
                        {instructions.instructions.map((step, i) => (
                          <li key={i}>{step}</li>
                        ))}
                      </ol>
                    ) : null}
                  </div>
                ) : (
                  <p className="text-sm text-sumi-muted">
                    Pilih e-wallet di atas untuk mendapatkan kode transaksi.
                  </p>
                )}
              </div>
            ) : null}

            {/* Rail 4: Ramah Lokal */}
            {activeRail === "LOKAL" ? (
              <div className="space-y-4">
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setLocalMethod("MANUAL_TRANSFER")}
                    className={`flex min-h-[48px] items-center gap-2.5 rounded-lg border px-4 py-3 text-left text-sm font-semibold transition-colors ${
                      localMethod === "MANUAL_TRANSFER"
                        ? "border-terracotta bg-terracotta-tint text-terracotta-ink"
                        : "border-sand-border bg-warm text-sumi hover:bg-sand"
                    }`}
                  >
                    <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Transfer Bank Manual</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setLocalMethod("CASH_ON_SITE")}
                    className={`flex min-h-[48px] items-center gap-2.5 rounded-lg border px-4 py-3 text-left text-sm font-semibold transition-colors ${
                      localMethod === "CASH_ON_SITE"
                        ? "border-terracotta bg-terracotta-tint text-terracotta-ink"
                        : "border-sand-border bg-warm text-sumi hover:bg-sand"
                    }`}
                  >
                    <Banknote className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Bayar Tunai di Tempat</span>
                  </button>
                </div>

                {localMethod === "MANUAL_TRANSFER" ? (
                  <form
                    onSubmit={handleManualTransferSubmit}
                    className="space-y-4 rounded-xl border border-sand-line bg-sand/40 p-4"
                  >
                    {hasBankAccount ? (
                      <div className="space-y-2">
                        <p className="text-xs font-semibold text-sumi-stone">
                          Rekening Tujuan ({invoice.provider.name})
                        </p>
                        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-warm p-3.5">
                          <div className="space-y-0.5 text-sm">
                            <p className="font-semibold text-sumi">
                              {bankDetails?.bankName || "Bank"}
                            </p>
                            <p className="font-mono text-lg font-bold text-sumi tabular-nums">
                              {bankDetails?.bankAccountNumber}
                            </p>
                            {bankDetails?.bankAccountHolder ? (
                              <p className="text-xs text-sumi-muted">
                                a.n. {bankDetails.bankAccountHolder}
                              </p>
                            ) : null}
                          </div>
                          <CopyButton
                            value={bankDetails?.bankAccountNumber ?? ""}
                            label="Salin Rekening"
                          />
                        </div>
                      </div>
                    ) : (
                      <p className="rounded-lg bg-amberink-tint p-3 text-sm text-amberink">
                        Penyedia les belum melengkapi nomor rekening bank.
                        Silakan pilih pembayaran online atau bayar tunai di
                        tempat.
                      </p>
                    )}

                    <div className="space-y-1.5">
                      <label
                        htmlFor="transfer-proof-input"
                        className="block text-sm font-semibold text-sumi"
                      >
                        Unggah Bukti Transfer
                      </label>
                      <input
                        id="transfer-proof-input"
                        type="file"
                        accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
                        onChange={(e) =>
                          setProofFile(e.target.files?.[0] ?? null)
                        }
                        className="block w-full min-h-[44px] rounded-lg border border-sand-border bg-warm px-3 py-2 text-sm text-sumi file:mr-3 file:rounded-md file:border-0 file:bg-sand file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-sumi hover:file:bg-sand-dark"
                      />
                      <p className="text-xs text-sumi-muted">
                        Format JPG, PNG, WEBP, atau PDF (maksimal 5 MB).
                      </p>
                    </div>

                    <Button
                      type="submit"
                      variant="primary"
                      loading={submitting}
                      disabled={submitting || !proofFile}
                    >
                      <Upload className="h-4 w-4" aria-hidden="true" />
                      <span>Kirim Bukti Transfer</span>
                    </Button>
                  </form>
                ) : (
                  <div className="space-y-4 rounded-xl border border-sand-line bg-sand/40 p-4">
                    <p className="text-sm leading-relaxed text-sumi">
                      Anda dapat membayar sebesar{" "}
                      <strong>{formatIdr(invoice.amount)}</strong> secara tunai
                      langsung kepada {invoice.provider.name}. Jadwal akan
                      diamankan sementara menunggu konfirmasi penerimaan tunai
                      dari penyedia les.
                    </p>
                    <Button
                      variant="primary"
                      loading={submitting}
                      disabled={submitting}
                      onClick={handleCashConfirm}
                    >
                      <Banknote className="h-4 w-4" aria-hidden="true" />
                      <span>Konfirmasi Bayar Tunai di Tempat</span>
                    </Button>
                  </div>
                )}
              </div>
            ) : null}
          </Card>

          {hasActiveOnlineCharge ? (
            <SandboxSimulatorCard
              onSimulate={handleSimulate}
              isSimulating={simulating}
              error={simError}
              lastFeedback={simFeedback}
            />
          ) : null}
        </>
      ) : null}
    </div>
  );
}
