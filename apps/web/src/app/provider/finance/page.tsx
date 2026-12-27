"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { RoleGuard } from "@/components/layout/RoleGuard";
import { ErrorState, LoadingState } from "@/components/ui";
import {
  FinancePayoutSection,
  type PayoutRequestPayload,
} from "@/components/workspace/FinancePayoutSection";
import { ApiClientError, apiClient } from "@/lib/api-client";
import type { ProviderFinanceSummary } from "@/lib/types";

function ProviderFinanceContent() {
  const [summary, setSummary] = useState<ProviderFinanceSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiClient.get<ProviderFinanceSummary>(
        "/provider/finance/summary"
      );
      setSummary(data);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal memuat ringkasan keuangan."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  const handleRequestPayout = async (payload: PayoutRequestPayload) => {
    setSubmitting(true);
    setSubmitError(null);
    setSuccessMessage(null);
    try {
      await apiClient.post("/provider/finance/payouts", payload);
      setSuccessMessage(
        "Pengajuan penarikan dana berhasil dikirim dan sedang menunggu proses admin."
      );
      await loadSummary();
    } catch (err) {
      setSubmitError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal mengajukan penarikan dana."
      );
      throw err;
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 md:py-10">
      <div className="space-y-1">
        <h1 className="font-serif text-3xl font-semibold text-sumi">
          Saldo & Payout
        </h1>
        <p className="text-sm text-sumi-muted">
          Pantau pendapatan online dan lokal, riwayat mutasi buku besar, serta
          pengajuan penarikan saldo ke rekening bank tempat les Anda.
        </p>
      </div>

      {loading ? (
        <LoadingState label="Memuat data keuangan..." />
      ) : error || !summary ? (
        <ErrorState
          message={error ?? "Data keuangan tidak tersedia."}
          onRetry={loadSummary}
        />
      ) : (
        <FinancePayoutSection
          summary={summary}
          onRequestPayout={handleRequestPayout}
          isSubmitting={submitting}
          error={submitError}
          successMessage={successMessage}
        />
      )}
    </div>
  );
}

export default function ProviderFinancePage() {
  return (
    <AppShell mode="provider">
      <RoleGuard allowedRoles={["PROVIDER_OWNER"]}>
        <ProviderFinanceContent />
      </RoleGuard>
    </AppShell>
  );
}
