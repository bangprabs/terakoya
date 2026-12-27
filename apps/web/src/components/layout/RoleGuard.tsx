"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Card, LoadingState } from "@/components/ui";
import { getDashboardPathForRole, useAuth } from "@/lib/auth-context";
import { ROLE_LABELS } from "@/lib/labels";
import type { UserRole } from "@/lib/types";

export function RoleGuard({
  allowedRoles,
  children,
}: {
  allowedRoles: UserRole[];
  children: React.ReactNode;
}) {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const pathname = usePathname() || "/";

  useEffect(() => {
    if (!isLoading && !user) {
      router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    }
  }, [isLoading, user, router, pathname]);

  if (isLoading || !user) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
        <LoadingState label="Memeriksa sesi akun..." />
      </div>
    );
  }

  if (!allowedRoles.includes(user.role)) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
        <Card padding="lg" className="space-y-4 text-center">
          <h1 className="font-serif text-2xl font-semibold text-sumi">
            Akses tidak tersedia untuk peran ini
          </h1>
          <p className="text-sm leading-relaxed text-sumi-muted">
            Saat ini Anda masuk sebagai{" "}
            <strong className="text-sumi">{ROLE_LABELS[user.role]}</strong>.
            Halaman ini hanya dapat dibuka oleh{" "}
            {allowedRoles.map((r) => ROLE_LABELS[r]).join(" atau ")}.
          </p>
          <div className="pt-2">
            <Link
              href={getDashboardPathForRole(user.role)}
              className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-terracotta px-5 text-sm font-semibold text-warm hover:bg-terracotta-dark"
            >
              Kembali ke Dashboard Saya
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  return <>{children}</>;
}
