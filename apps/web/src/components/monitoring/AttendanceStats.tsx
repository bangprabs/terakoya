"use client";

import React from "react";
import { Card } from "@/components/ui";
import { formatDecimalId } from "@/lib/labels";
import type { MonitoringStats } from "@/lib/types";

export function AttendanceStats({ stats }: { stats: MonitoringStats }) {
  const attendanceText =
    stats.totalRecordedSessions > 0
      ? `${formatDecimalId(stats.attendanceRate, 1)}%`
      : "0%";

  const comprehensionText =
    stats.avgComprehension !== null
      ? `${formatDecimalId(stats.avgComprehension, 2)}/5`
      : "Belum ada";

  return (
    <section aria-label="Statistik kehadiran dan pemahaman" className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Card padding="md" className="space-y-1.5">
          <p className="text-xs font-semibold text-sumi-stone">
            Tingkat Kehadiran
          </p>
          <p className="font-serif text-3xl font-semibold text-matcha-ink tabular-nums">
            {attendanceText}
          </p>
          <p className="text-xs text-sumi-muted">
            Dari {stats.totalRecordedSessions} sesi tercatat (di luar izin)
          </p>
        </Card>

        <Card padding="md" className="space-y-1.5">
          <p className="text-xs font-semibold text-sumi-stone">
            Pertemuan Selesai
          </p>
          <p className="font-serif text-3xl font-semibold text-sumi tabular-nums">
            {stats.completedSessions}
          </p>
          <p className="text-xs text-sumi-muted">
            Laporan belajar sudah masuk
          </p>
        </Card>

        <Card padding="md" className="space-y-1.5">
          <p className="text-xs font-semibold text-sumi-stone">
            Rata-rata Pemahaman
          </p>
          <p className="font-serif text-3xl font-semibold text-sumi tabular-nums">
            {comprehensionText}
          </p>
          <p className="text-xs text-sumi-muted">
            Penilaian tutor skala 1 sampai 5
          </p>
        </Card>
      </div>

      {stats.bySubject.length > 0 ? (
        <Card padding="md" className="space-y-3">
          <h3 className="font-serif text-lg font-semibold text-sumi">
            Rincian per Mata Pelajaran
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[320px] text-left text-sm">
              <thead>
                <tr className="border-b border-sand-line text-xs text-sumi-stone">
                  <th className="pb-2 pr-4 font-semibold">Mata Pelajaran</th>
                  <th className="pb-2 pr-4 font-semibold">Sesi</th>
                  <th className="pb-2 pr-4 font-semibold">Kehadiran</th>
                  <th className="pb-2 text-right font-semibold">Pemahaman</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sand-line/70">
                {stats.bySubject.map((item) => (
                  <tr key={item.subjectId}>
                    <td className="py-2.5 pr-4 font-semibold text-sumi">
                      {item.subjectName}
                    </td>
                    <td className="py-2.5 pr-4 text-sumi-muted tabular-nums">
                      {item.totalSessions}
                    </td>
                    <td className="py-2.5 pr-4 font-medium text-matcha-ink tabular-nums">
                      {formatDecimalId(item.attendanceRate, 1)}%
                    </td>
                    <td className="py-2.5 text-right font-medium text-sumi tabular-nums">
                      {item.avgComprehension !== null
                        ? `${formatDecimalId(item.avgComprehension, 2)}/5`
                        : "Belum dinilai"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}
    </section>
  );
}
