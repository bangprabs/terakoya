"use client";

import React from "react";
import { BookOpen, Calendar, FileText, MessageSquare, Star } from "lucide-react";
import { Badge, Card, EmptyState, StatusBadge } from "@/components/ui";
import {
  formatIndonesianDate,
  formatSessionTimeRangeWib,
} from "@/lib/labels";
import type { MonitoringTimelineItem } from "@/lib/types";

export interface ChildTimelineProps {
  items: MonitoringTimelineItem[];
  emptyTitle?: string;
  emptyDescription?: string;
}

export function ChildTimeline({
  items,
  emptyTitle = "Belum ada laporan sesi",
  emptyDescription = "Setelah tutor mengisi laporan kehadiran dan catatan belajar, riwayat perkembangan anak akan tampil di sini.",
}: ChildTimelineProps) {
  if (items.length === 0) {
    return <EmptyState title={emptyTitle} description={emptyDescription} />;
  }

  return (
    <ol className="space-y-4" aria-label="Linimasa laporan belajar anak">
      {items.map((item) => (
        <li key={item.id}>
          <Card padding="md" className="space-y-3.5">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-sumi-stone">
                  <span className="inline-flex items-center gap-1 font-medium">
                    <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                    {formatIndonesianDate(item.startAt)}
                  </span>
                  <span>{formatSessionTimeRangeWib(item.startAt, item.endAt)}</span>
                </div>
                <h3 className="font-serif text-lg font-semibold text-sumi">
                  {item.program.title}
                </h3>
                <p className="text-xs text-sumi-muted">
                  {item.program.subject.name}, tutor {item.tutor.displayName} (
                  {item.program.provider.name})
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={item.attendance} domain="attendance" />
                {item.comprehensionScore !== null ? (
                  <Badge tone="amber">
                    <Star
                      className="h-3.5 w-3.5 fill-amberink text-amberink"
                      aria-hidden="true"
                    />
                    <span className="tabular-nums">
                      {item.comprehensionScore}/5
                    </span>
                  </Badge>
                ) : null}
              </div>
            </div>

            {item.topicSummary ? (
              <div className="flex items-start gap-2 rounded-lg bg-sand/60 px-3.5 py-2.5 text-sm">
                <BookOpen
                  className="mt-0.5 h-4 w-4 shrink-0 text-sumi-stone"
                  aria-hidden="true"
                />
                <div className="space-y-0.5">
                  <p className="text-xs font-semibold text-sumi-stone">
                    Materi Pertemuan
                  </p>
                  <p className="font-medium text-sumi">{item.topicSummary}</p>
                </div>
              </div>
            ) : (
              <p className="rounded-lg bg-sand/40 px-3.5 py-2 text-xs text-sumi-muted">
                Ringkasan materi belum tersedia untuk sesi ini.
              </p>
            )}

            {item.homework ? (
              <div className="flex items-start gap-2 text-sm">
                <FileText
                  className="mt-0.5 h-4 w-4 shrink-0 text-sumi-stone"
                  aria-hidden="true"
                />
                <div className="space-y-0.5">
                  <p className="text-xs font-semibold text-sumi-stone">
                    Tugas Rumah
                  </p>
                  <p className="whitespace-pre-line text-sumi">
                    {item.homework}
                  </p>
                </div>
              </div>
            ) : null}

            {item.parentNote ? (
              <div className="flex items-start gap-2 rounded-lg border border-sand-line bg-washi px-3.5 py-2.5 text-sm">
                <MessageSquare
                  className="mt-0.5 h-4 w-4 shrink-0 text-terracotta-ink"
                  aria-hidden="true"
                />
                <div className="space-y-0.5">
                  <p className="text-xs font-semibold text-sumi-stone">
                    Catatan Tutor untuk Orang Tua
                  </p>
                  <p className="whitespace-pre-line text-sumi">
                    {item.parentNote}
                  </p>
                </div>
              </div>
            ) : null}
          </Card>
        </li>
      ))}
    </ol>
  );
}
