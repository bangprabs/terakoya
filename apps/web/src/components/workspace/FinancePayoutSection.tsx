"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Wallet } from "lucide-react";
import {
  Button,
  Card,
  EmptyState,
  Input,
  StatusBadge,
} from "@/components/ui";
import {
  formatDateTimeWib,
  formatIdr,
  getLedgerEntryTypeLabel,
} from "@/lib/labels";
import type { ProviderFinanceSummary } from "@/lib/types";

export interface PayoutRequestPayload {
  amount: number;
  bankName?: string;
  bankAccountNumber?: string;
  bankAccountHolder?: string;
}

export interface FinancePayoutSectionProps {
  summary: ProviderFinanceSummary;
  onRequestPayout: (payload: PayoutRequestPayload) => Promise<void>;
  isSubmitting?: boolean;
  error?: string | null;
  successMessage?: string | null;
}

export function FinancePayoutSection({
  summary,
  onRequestPayout,
  isSubmitting = false,
  error = null,
  successMessage = null,
}: FinancePayoutSectionProps) {
  const isVerified = summary.verificationStatus === "VERIFIED";
  const canSubmit = isVerified && summary.availableBalance > 0;

  const [amount, setAmount] = useState("");
  const [bankName, setBankName] = useState(summary.bankAccount.bankName ?? "");
  const [bankAccountNumber, setBankAccountNumber] = useState(
    summary.bankAccount.bankAccountNumber ?? ""
  );
  const [bankAccountHolder, setBankAccountHolder] = useState(
    summary.bankAccount.bankAccountHolder ?? ""
  );
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    setBankName((prev) => prev || summary.bankAccount.bankName || "");
    setBankAccountNumber(
      (prev) => prev || summary.bankAccount.bankAccountNumber || ""
    );
    setBankAccountHolder(
      (prev) => prev || summary.bankAccount.bankAccountHolder || ""
    );
  }, [summary.bankAccount]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    if (!isVerified) {
      setLocalError("Verifikasi akun terlebih dahulu untuk menarik dana.");
      return;
    }

    const parsedAmount = Math.round(Number(amount));
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setLocalError("Nominal penarikan harus lebih dari 0.");
      return;
    }
    if (parsedAmount > summary.availableBalance) {
      setLocalError("Nominal penarikan melebihi saldo tersedia.");
      return;
    }
    if (
      !bankName.trim() ||
      !bankAccountNumber.trim() ||
      !bankAccountHolder.trim()
    ) {
      setLocalError("Lengkapi nama bank, nomor rekening, dan nama pemilik rekening.");
      return;
    }

    try {
      await onRequestPayout({
        amount: parsedAmount,
        bankName: bankName.trim(),
        bankAccountNumber: bankAccountNumber.trim(),
        bankAccountHolder: bankAccountHolder.trim(),
      });
      setAmount("");
    } catch {
      // Keep the entered amount so the user can retry without retyping.
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Card className="space-y-1">
          <p className="text-xs font-semibold text-sumi-stone">Saldo Tersedia</p>
          <p className="font-serif text-3xl font-bold text-matcha-ink tabular-nums">
            {formatIdr(summary.availableBalance)}
          </p>
          <p className="text-xs text-sumi-muted">
            Siap ditarik dari transaksi online yang telah lunas.
          </p>
        </Card>
        <Card className="space-y-1">
          <p className="text-xs font-semibold text-sumi-stone">
            Menunggu Pencairan
          </p>
          <p className="font-serif text-3xl font-bold text-amberink tabular-nums">
            {formatIdr(summary.pendingPayout)}
          </p>
          <p className="text-xs text-sumi-muted">
            Dana sedang dalam antrean transfer admin.
          </p>
        </Card>
        <Card className="space-y-1">
          <p className="text-xs font-semibold text-sumi-stone">
            Total Sudah Ditarik
          </p>
          <p className="font-serif text-3xl font-bold text-sumi tabular-nums">
            {formatIdr(summary.totalWithdrawn)}
          </p>
          <p className="text-xs text-sumi-muted">
            Akumulasi pencairan dana yang selesai ditransfer.
          </p>
        </Card>
        <Card className="space-y-1">
          <p className="text-xs font-semibold text-sumi-stone">
            Pemasukan Online
          </p>
          <p className="font-serif text-2xl font-bold text-sumi tabular-nums">
            {formatIdr(summary.totalOnlineRevenue)}
          </p>
        </Card>
        <Card className="space-y-1">
          <p className="text-xs font-semibold text-sumi-stone">
            Pemasukan Lokal (Transfer / Tunai)
          </p>
          <p className="font-serif text-2xl font-bold text-sumi tabular-nums">
            {formatIdr(summary.totalOfflineRevenue)}
          </p>
        </Card>
        <Card className="space-y-1">
          <p className="text-xs font-semibold text-sumi-stone">
            Total Komisi Platform
          </p>
          <p className="font-serif text-2xl font-bold text-sumi-muted tabular-nums">
            {formatIdr(summary.totalPlatformFees)}
          </p>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_1.15fr]">
        {/* Payout request form */}
        <Card className="space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <h2 className="flex items-center gap-2 font-serif text-xl font-semibold text-sumi">
                <Wallet className="h-5 w-5 text-terracotta-ink" aria-hidden="true" />
                Ajukan Penarikan Dana
              </h2>
              <p className="text-xs text-sumi-muted">
                Dana dikirim ke rekening bank tempat les setelah ditinjau admin.
              </p>
            </div>
            <StatusBadge
              status={summary.verificationStatus}
              domain="verification"
            />
          </div>

          {!isVerified ? (
            <div
              role="note"
              className="flex items-start gap-3 rounded-lg border border-amberink/30 bg-amberink-tint p-3.5 text-sm text-amberink"
            >
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              <div className="space-y-1.5">
                <p className="font-semibold">
                  Verifikasi akun terlebih dahulu untuk menarik dana
                </p>
                <p className="text-xs leading-relaxed">
                  Unggah ijazah, sertifikat pengajar, atau identitas pada
                  halaman Profil & Verifikasi agar pencairan saldo online dapat
                  diproses.
                </p>
                <Link
                  href="/provider/profile#verifikasi"
                  className="inline-flex min-h-[44px] items-center font-semibold underline hover:opacity-80"
                >
                  Buka Halaman Verifikasi
                </Link>
              </div>
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div className="space-y-1.5">
              <Input
                label="Nominal Penarikan (Rp)"
                type="number"
                min={1}
                max={Math.max(1, summary.availableBalance)}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                disabled={!canSubmit || isSubmitting}
                placeholder="250000"
              />
              {canSubmit ? (
                <button
                  type="button"
                  onClick={() => setAmount(String(summary.availableBalance))}
                  className="inline-flex min-h-[44px] items-center text-xs font-semibold text-terracotta-ink hover:underline"
                >
                  Tarik semua saldo ({formatIdr(summary.availableBalance)})
                </button>
              ) : null}
            </div>

            <Input
              label="Nama Bank"
              value={bankName}
              onChange={(e) => setBankName(e.target.value)}
              disabled={!canSubmit || isSubmitting}
              placeholder="Contoh: BCA"
            />
            <Input
              label="Nomor Rekening"
              value={bankAccountNumber}
              onChange={(e) => setBankAccountNumber(e.target.value)}
              disabled={!canSubmit || isSubmitting}
              placeholder="Contoh: 1234567890"
            />
            <Input
              label="Nama Pemilik Rekening"
              value={bankAccountHolder}
              onChange={(e) => setBankAccountHolder(e.target.value)}
              disabled={!canSubmit || isSubmitting}
              placeholder="Sesuai buku tabungan"
            />

            {localError || error ? (
              <p
                role="alert"
                className="rounded-lg border border-danger/30 bg-danger-tint px-3.5 py-2.5 text-sm font-medium text-danger"
              >
                {localError || error}
              </p>
            ) : null}
            {successMessage ? (
              <p
                role="status"
                className="rounded-lg border border-matcha/30 bg-matcha-tint px-3.5 py-2.5 text-sm font-medium text-matcha-ink"
              >
                {successMessage}
              </p>
            ) : null}

            <Button
              type="submit"
              loading={isSubmitting}
              disabled={!canSubmit || isSubmitting}
              className="w-full"
            >
              Ajukan Penarikan Dana
            </Button>
          </form>
        </Card>

        {/* Payout history */}
        <Card className="space-y-4">
          <div className="space-y-0.5">
            <h2 className="font-serif text-xl font-semibold text-sumi">
              Riwayat Penarikan Dana
            </h2>
            <p className="text-xs text-sumi-muted">
              Status pengajuan payout dan nomor referensi transfer dari admin.
            </p>
          </div>

          {summary.payoutRequests.length === 0 ? (
            <EmptyState
              title="Belum ada pengajuan penarikan"
              description="Riwayat penarikan dana Anda akan muncul di sini setelah pengajuan pertama dibuat."
              className="py-8"
            />
          ) : (
            <ul className="space-y-3">
              {summary.payoutRequests.map((req) => (
                <li
                  key={req.id}
                  className="space-y-2 rounded-lg border border-sand-line bg-sand/30 p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-serif text-lg font-bold text-sumi tabular-nums">
                      {formatIdr(req.amount)}
                    </p>
                    <StatusBadge status={req.status} domain="payout" />
                  </div>
                  <p className="text-xs text-sumi-muted">
                    {req.bankName}, {req.bankAccountNumber} a.n.{" "}
                    {req.bankAccountHolder}
                  </p>
                  <p className="text-[11px] text-sumi-stone">
                    Diajukan {formatDateTimeWib(req.createdAt)}
                  </p>
                  {req.transferReference ? (
                    <p className="rounded-md bg-matcha-tint px-2.5 py-1.5 text-xs font-medium text-matcha-ink">
                      Referensi Transfer: {req.transferReference}
                    </p>
                  ) : null}
                  {req.rejectionReason ? (
                    <p className="rounded-md bg-danger-tint px-2.5 py-1.5 text-xs font-medium text-danger">
                      Alasan ditolak: {req.rejectionReason}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {/* Ledger table */}
      <Card className="space-y-4">
        <div className="space-y-0.5">
          <h2 className="font-serif text-xl font-semibold text-sumi">
            Mutasi Buku Besar (Ledger)
          </h2>
          <p className="text-xs text-sumi-muted">
            Catatan seluruh kredit transaksi online, komisi platform, refund,
            dan penarikan dana.
          </p>
        </div>

        {summary.ledgerEntries.length === 0 ? (
          <EmptyState
            title="Belum ada mutasi saldo"
            description="Mutasi akan tercatat otomatis saat tagihan online dibayar lunas."
            className="py-8"
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-sand-line text-xs font-semibold text-sumi-stone">
                  <th className="py-2.5 pr-4">Tanggal</th>
                  <th className="py-2.5 pr-4">Jenis</th>
                  <th className="py-2.5 pr-4">Keterangan</th>
                  <th className="py-2.5 text-right">Nominal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sand-line">
                {summary.ledgerEntries.map((entry) => {
                  const isFeeEntry =
                    entry.type === "PLATFORM_FEE" ||
                    entry.type === "REFUND_REVERSAL_FEE";
                  const isNegative = entry.amount < 0;
                  const amountClass = isFeeEntry
                    ? "text-sumi-muted"
                    : isNegative
                      ? "text-danger"
                      : "text-matcha-ink";
                  const amountText = isFeeEntry
                    ? formatIdr(entry.amount)
                    : `${isNegative ? "" : "+"}${formatIdr(entry.amount)}`;
                  return (
                    <tr key={entry.id}>
                      <td className="whitespace-nowrap py-3 pr-4 text-xs text-sumi-stone">
                        {formatDateTimeWib(entry.createdAt)}
                      </td>
                      <td className="whitespace-nowrap py-3 pr-4 text-xs font-semibold text-sumi">
                        <p>{getLedgerEntryTypeLabel(entry.type)}</p>
                        {isFeeEntry ? (
                          <p className="mt-0.5 text-[11px] font-medium text-sumi-stone">
                            Non-saldo (komisi platform)
                          </p>
                        ) : null}
                      </td>
                      <td className="py-3 pr-4 text-xs text-sumi-muted">
                        <p>{entry.description}</p>
                        {entry.invoice ? (
                          <p className="mt-0.5 text-[11px] text-sumi-stone">
                            Tagihan: {entry.invoice.invoiceNumber}
                          </p>
                        ) : null}
                      </td>
                      <td
                        className={`whitespace-nowrap py-3 text-right font-semibold tabular-nums ${amountClass}`}
                      >
                        {amountText}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
