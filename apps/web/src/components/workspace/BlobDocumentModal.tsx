"use client";

import React, { useEffect, useState } from "react";
import { Download, ExternalLink } from "lucide-react";
import { ErrorState, LoadingState, Modal } from "@/components/ui";
import { ApiClientError, apiClient } from "@/lib/api-client";

export interface BlobDocumentModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  fileUrl: string | null;
  fileName?: string;
}

export function BlobDocumentModal({
  open,
  onClose,
  title,
  fileUrl,
  fileName,
}: BlobDocumentModalProps) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [mimeType, setMimeType] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    if (!open || !fileUrl) {
      setObjectUrl(null);
      setMimeType("");
      setError(null);
      setLoading(false);
      return;
    }

    let active = true;
    let createdUrl: string | null = null;
    setLoading(true);
    setError(null);
    setObjectUrl(null);

    apiClient
      .fetchBlob(fileUrl)
      .then((blob) => {
        if (!active) return;
        createdUrl = URL.createObjectURL(blob);
        setMimeType(blob.type || "");
        setObjectUrl(createdUrl);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof ApiClientError
            ? err.message
            : "Dokumen tidak dapat dimuat saat ini."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [open, fileUrl, retryCount]);

  const isPdf = mimeType === "application/pdf";
  const isImage = mimeType.startsWith("image/");

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={fileName}
      size="lg"
    >
      <div className="space-y-4">
        {loading ? (
          <LoadingState label="Memuat dokumen secara aman..." />
        ) : error ? (
          <ErrorState
            message={error}
            onRetry={() => setRetryCount((c) => c + 1)}
          />
        ) : objectUrl ? (
          <>
            <div className="overflow-hidden rounded-xl border border-sand-line bg-sand/40">
              {isPdf ? (
                <iframe
                  src={objectUrl}
                  title={title}
                  className="h-[60vh] w-full bg-warm"
                />
              ) : isImage ? (
                <div className="flex max-h-[65vh] items-center justify-center overflow-auto p-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={objectUrl}
                    alt={title}
                    className="max-h-[60vh] w-auto rounded-lg object-contain"
                  />
                </div>
              ) : (
                <div className="p-8 text-center text-sm text-sumi-muted">
                  Pratinjau langsung tidak tersedia untuk format file ini. Silakan
                  unduh file untuk membukanya.
                </div>
              )}
            </div>

            <div className="flex flex-wrap justify-end gap-2.5">
              <a
                href={objectUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-sand-border bg-warm px-4 text-sm font-semibold text-sumi hover:bg-sand"
              >
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
                Buka di Tab Baru
              </a>
              <a
                href={objectUrl}
                download={fileName || "dokumen"}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-sumi px-4 text-sm font-semibold text-warm hover:bg-sumi-soft"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Unduh File
              </a>
            </div>
          </>
        ) : null}
      </div>
    </Modal>
  );
}
