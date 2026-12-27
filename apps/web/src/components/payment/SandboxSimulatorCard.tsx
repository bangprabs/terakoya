"use client";

import React from "react";
import { AlertTriangle, CheckCircle2, Clock, FlaskConical } from "lucide-react";
import { Button } from "@/components/ui";

export type SandboxOutcome = "PAID" | "FAILED" | "EXPIRED";

export interface SandboxSimulatorCardProps {
  onSimulate: (outcome: SandboxOutcome) => void;
  isSimulating: boolean;
  error?: string | null;
  lastFeedback?: string | null;
}

export function SandboxSimulatorCard({
  onSimulate,
  isSimulating,
  error,
  lastFeedback,
}: SandboxSimulatorCardProps) {
  return (
    <section
      aria-label="Simulator pembayaran sandbox"
      className="space-y-4 rounded-xl border border-amberink/35 bg-amberink-tint p-5 print:hidden"
    >
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-warm text-amberink"
        >
          <FlaskConical className="h-5 w-5" />
        </span>
        <div className="space-y-1">
          <h3 className="font-serif text-lg font-semibold text-amberink">
            Simulasi Pembayaran Sandbox
          </h3>
          <p className="text-sm leading-relaxed text-sumi">
            Lingkungan uji coba aktif dan tidak ada dana asli yang ditarik.
            Gunakan tombol di bawah untuk mensimulasikan balasan gateway
            pembayaran pada tagihan ini.
          </p>
        </div>
      </div>

      {error ? (
        <p
          role="alert"
          className="rounded-lg border border-danger/30 bg-danger-tint px-3.5 py-2.5 text-sm font-medium text-danger"
        >
          {error}
        </p>
      ) : null}

      {lastFeedback ? (
        <p
          role="status"
          className="rounded-lg border border-sand-line bg-warm px-3.5 py-2.5 text-sm text-sumi"
        >
          {lastFeedback}
        </p>
      ) : null}

      <div className="grid gap-2.5 sm:grid-cols-3">
        <Button
          variant="primary"
          size="md"
          disabled={isSimulating}
          loading={isSimulating}
          onClick={() => onSimulate("PAID")}
          className="bg-matcha hover:bg-matcha-ink"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Simulasikan Bayar Berhasil</span>
        </Button>

        <Button
          variant="outline"
          size="md"
          disabled={isSimulating}
          onClick={() => onSimulate("FAILED")}
          className="border-danger/40 text-danger hover:bg-danger-tint"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Simulasikan Gagal</span>
        </Button>

        <Button
          variant="outline"
          size="md"
          disabled={isSimulating}
          onClick={() => onSimulate("EXPIRED")}
        >
          <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Simulasikan Kedaluwarsa</span>
        </Button>
      </div>
    </section>
  );
}
