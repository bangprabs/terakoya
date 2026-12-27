"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  BookOpen,
  Building2,
  CalendarClock,
  CheckCheck,
  Compass,
  FileText,
  Home,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  ShieldCheck,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { TerakoyaLogo } from "@/components/brand/TerakoyaLogo";
import { Button } from "@/components/ui";
import { apiClient } from "@/lib/api-client";
import { getDashboardPathForRole, useAuth } from "@/lib/auth-context";
import { ROLE_LABELS, formatShortDateWib, formatTimeWib, isSafeRelativePath } from "@/lib/labels";
import type { NotificationItem, NotificationsPayload } from "@/lib/types";

export type AppShellMode = "public" | "parent" | "tutor" | "provider" | "admin";

interface NavItem {
  href: string;
  label: string;
  mobileLabel?: string;
  group?: string;
  icon: "home" | "explore" | "dashboard" | "children" | "invoices" | "calendar" | "profile" | "verify" | "tutors" | "programs" | "bookings" | "finance" | "settings";
}

function NavIcon({ icon, className = "h-4 w-4 shrink-0" }: { icon: NavItem["icon"]; className?: string }) {
  switch (icon) {
    case "home":
      return <Home className={className} aria-hidden="true" />;
    case "explore":
      return <Compass className={className} aria-hidden="true" />;
    case "dashboard":
      return <LayoutDashboard className={className} aria-hidden="true" />;
    case "children":
      return <Users className={className} aria-hidden="true" />;
    case "invoices":
      return <FileText className={className} aria-hidden="true" />;
    case "calendar":
      return <CalendarClock className={className} aria-hidden="true" />;
    case "profile":
      return <Building2 className={className} aria-hidden="true" />;
    case "verify":
      return <ShieldCheck className={className} aria-hidden="true" />;
    case "tutors":
      return <Users className={className} aria-hidden="true" />;
    case "programs":
      return <BookOpen className={className} aria-hidden="true" />;
    case "bookings":
      return <CalendarClock className={className} aria-hidden="true" />;
    case "finance":
      return <Wallet className={className} aria-hidden="true" />;
    case "settings":
      return <Settings className={className} aria-hidden="true" />;
  }
}

const ROLE_NAV_ITEMS: Record<Exclude<AppShellMode, "public">, NavItem[]> = {
  parent: [
    { href: "/parent", label: "Ringkasan", mobileLabel: "Ringkasan", icon: "dashboard" },
    { href: "/parent/children", label: "Profil Anak", mobileLabel: "Anak", icon: "children" },
    { href: "/parent/bookings", label: "Pendaftaran", mobileLabel: "Daftar", icon: "bookings" },
    { href: "/parent/invoices", label: "Tagihan", mobileLabel: "Tagihan", icon: "invoices" },
    { href: "/explore", label: "Cari Les", mobileLabel: "Cari", icon: "explore" },
  ],
  tutor: [
    { href: "/tutor", label: "Jadwal Mengajar", mobileLabel: "Jadwal", icon: "calendar" },
  ],
  provider: [
    { href: "/provider", label: "Ringkasan", group: "Operasional", icon: "dashboard" },
    { href: "/provider/programs", label: "Program", group: "Operasional", icon: "programs" },
    { href: "/provider/enrollments", label: "Pendaftaran", group: "Operasional", icon: "bookings" },
    { href: "/provider/tutors", label: "Tutor", group: "Operasional", icon: "tutors" },
    { href: "/provider/profile", label: "Profil & Verifikasi", group: "Usaha", icon: "profile" },
    { href: "/provider/finance", label: "Saldo & Payout", group: "Keuangan", icon: "finance" },
    { href: "/tutor", label: "Jadwal Mengajar", group: "Mengajar", icon: "calendar" },
  ],
  admin: [
    { href: "/admin", label: "Panel Admin", group: "Moderasi", icon: "verify" },
    { href: "/explore", label: "Direktori Publik", group: "Platform", icon: "explore" },
  ],
};

function normalizeNotificationLink(link: string): string {
  switch (link) {
    case "/provider/invoices":
      return "/provider/enrollments?tab=payments";
    case "/provider/bookings":
      return "/provider/enrollments";
    case "/provider/verification":
      return "/provider/profile#verifikasi";
    case "/tutor/sessions":
      return "/tutor";
    case "/admin/verifications":
      return "/admin?tab=verifications";
    default:
      return link;
  }
}

function isNavActive(pathname: string, href: string): boolean {
  if (href === "/" || href === "/parent" || href === "/tutor" || href === "/provider" || href === "/admin") {
    return pathname === href;
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

function NotificationButton() {
  const { user } = useAuth();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const loadNotifications = useCallback(async (showSpinner: boolean) => {
    if (!user) return;
    if (showSpinner) setLoading(true);
    setError(null);
    try {
      const payload = await apiClient.get<NotificationsPayload>("/notifications", {
        query: { limit: 10 },
      });
      setUnreadCount(payload.unreadCount);
      setItems(payload.items);
    } catch {
      if (showSpinner) {
        setError("Tidak dapat memuat notifikasi saat ini.");
      }
    } finally {
      if (showSpinner) setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!user) {
      setUnreadCount(0);
      setItems([]);
      return;
    }
    loadNotifications(false);
  }, [user, loadNotifications]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    const handleClick = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("keydown", handleKey);
    document.addEventListener("mousedown", handleClick);
    return () => {
      document.removeEventListener("keydown", handleKey);
      document.removeEventListener("mousedown", handleClick);
    };
  }, [open]);

  if (!user) return null;

  const handleToggle = () => {
    const next = !open;
    setOpen(next);
    if (next) loadNotifications(true);
  };

  const handleMarkAllRead = async () => {
    try {
      await apiClient.post("/notifications/read-all");
      setUnreadCount(0);
      setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
    } catch {
      setError("Gagal menandai semua notifikasi.");
    }
  };

  const handleOpenItem = async (item: NotificationItem) => {
    if (!item.isRead) {
      await apiClient.patch(`/notifications/${item.id}/read`).catch(() => undefined);
      setItems((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n))
      );
      setUnreadCount((count) => Math.max(0, count - 1));
    }
    setOpen(false);
    if (isSafeRelativePath(item.link)) {
      router.push(normalizeNotificationLink(item.link));
    }
  };

  return (
    <div ref={panelRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={handleToggle}
        aria-expanded={open}
        aria-label={
          unreadCount > 0
            ? `Notifikasi (${unreadCount} belum dibaca)`
            : "Notifikasi"
        }
        className="relative inline-flex h-11 w-11 items-center justify-center rounded-lg border border-sand-line bg-warm text-sumi hover:bg-sand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-terracotta"
      >
        <Bell className="h-5 w-5" aria-hidden="true" />
        {unreadCount > 0 ? (
          <span
            aria-hidden="true"
            className="absolute -right-1 -top-1 inline-flex min-h-[20px] min-w-[20px] items-center justify-center rounded-md bg-terracotta px-1 text-[11px] font-bold text-warm"
          >
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          role="region"
          aria-label="Daftar notifikasi"
          className="absolute right-0 top-full z-40 mt-2 w-[min(92vw,360px)] rounded-xl border border-sand-line bg-warm p-3"
        >
          <div className="flex items-center justify-between border-b border-sand-line pb-2.5">
            <p className="font-serif text-base font-semibold text-sumi">
              Notifikasi
            </p>
            {unreadCount > 0 ? (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-md px-2 text-xs font-semibold text-terracotta-ink hover:bg-terracotta-tint"
              >
                <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Tandai dibaca
              </button>
            ) : null}
          </div>

          <div className="mt-2 max-h-80 space-y-1.5 overflow-y-auto">
            {loading ? (
              <p className="px-2 py-6 text-center text-sm text-sumi-muted">
                Memuat notifikasi...
              </p>
            ) : error ? (
              <p className="px-2 py-4 text-center text-sm text-danger">{error}</p>
            ) : items.length === 0 ? (
              <p className="px-2 py-6 text-center text-sm text-sumi-muted">
                Belum ada notifikasi baru.
              </p>
            ) : (
              items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleOpenItem(item)}
                  className={`block w-full rounded-lg border px-3 py-2.5 text-left transition-colors hover:bg-sand ${
                    item.isRead
                      ? "border-transparent bg-warm"
                      : "border-terracotta/25 bg-terracotta-tint/55"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-sm font-semibold text-sumi">
                      {item.title}
                    </span>
                    {!item.isRead ? (
                      <span
                        className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-terracotta"
                        aria-label="Belum dibaca"
                      />
                    ) : null}
                  </div>
                  <p className="mt-0.5 text-xs leading-relaxed text-sumi-muted">
                    {item.body}
                  </p>
                  <p className="mt-1 text-[11px] text-sumi-stone">
                    {formatShortDateWib(item.createdAt)}, {formatTimeWib(item.createdAt)} WIB
                  </p>
                </button>
              ))
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function AppShell({
  mode = "public",
  children,
}: {
  mode?: AppShellMode;
  children: React.ReactNode;
}) {
  const pathname = usePathname() || "/";
  const router = useRouter();
  const { user, isLoading, logout } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const menuTriggerRef = useRef<HTMLButtonElement>(null);

  const closeMobileMenu = useCallback(() => {
    setMobileMenuOpen(false);
    menuTriggerRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeMobileMenu();
      }
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [mobileMenuOpen, closeMobileMenu]);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  const handleLogout = async () => {
    await logout();
    router.push("/");
  };

  const hasSidebar = mode === "provider" || mode === "admin";
  const hasBottomNav = mode === "parent" || mode === "tutor";
  const roleItems = mode === "public" ? [] : ROLE_NAV_ITEMS[mode];

  const groupedSidebarItems: Array<{ group: string; items: NavItem[] }> = [];
  if (hasSidebar) {
    const map = new Map<string, NavItem[]>();
    for (const item of roleItems) {
      const key = item.group ?? "Menu";
      const bucket = map.get(key) ?? [];
      bucket.push(item);
      map.set(key, bucket);
    }
    for (const [group, items] of map.entries()) {
      groupedSidebarItems.push({ group, items });
    }
  }

  return (
    <div className="flex min-h-dvh flex-col bg-washi text-sumi">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-sumi focus:px-4 focus:py-3 focus:text-sm focus:font-semibold focus:text-warm"
      >
        Lewati ke konten utama
      </a>

      <header className="sticky top-0 z-30 border-b border-sand-line bg-washi print:hidden">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            {hasSidebar ? (
              <button
                ref={menuTriggerRef}
                type="button"
                onClick={() => setMobileMenuOpen((v) => !v)}
                aria-expanded={mobileMenuOpen}
                aria-label="Buka menu navigasi"
                className="inline-flex h-11 items-center gap-2 rounded-lg border border-sand-line bg-warm px-3 text-sm font-semibold text-sumi hover:bg-sand lg:hidden"
              >
                <Menu className="h-5 w-5" aria-hidden="true" />
                <span>Menu</span>
              </button>
            ) : null}
            <Link
              href="/"
              className="inline-flex min-h-[44px] items-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-terracotta"
            >
              <TerakoyaLogo variant="full" />
            </Link>
          </div>

          {mode === "public" ? (
            <>
              <nav
                aria-label="Navigasi utama"
                className="hidden items-center gap-1 md:flex"
              >
                <Link
                  href="/"
                  className={`inline-flex min-h-[44px] items-center rounded-lg px-3.5 text-sm font-semibold transition-colors ${
                    isNavActive(pathname, "/")
                      ? "bg-sand text-sumi"
                      : "text-sumi-muted hover:bg-sand/70 hover:text-sumi"
                  }`}
                >
                  Beranda
                </Link>
                <Link
                  href="/explore"
                  className={`inline-flex min-h-[44px] items-center rounded-lg px-3.5 text-sm font-semibold transition-colors ${
                    isNavActive(pathname, "/explore")
                      ? "bg-sand text-sumi"
                      : "text-sumi-muted hover:bg-sand/70 hover:text-sumi"
                  }`}
                >
                  Cari Tempat Les
                </Link>
                {user ? (
                  <Link
                    href={getDashboardPathForRole(user.role)}
                    className="inline-flex min-h-[44px] items-center rounded-lg px-3.5 text-sm font-semibold text-sumi-muted hover:bg-sand/70 hover:text-sumi"
                  >
                    Dashboard
                  </Link>
                ) : null}
              </nav>

              <div className="flex items-center gap-2">
                {!isLoading && user ? <NotificationButton /> : null}

                <div className="hidden items-center gap-2 md:flex">
                  {isLoading ? (
                    <span className="text-xs text-sumi-muted">Memeriksa sesi...</span>
                  ) : user ? (
                    <Button variant="outline" size="sm" onClick={handleLogout}>
                      <LogOut className="h-4 w-4" aria-hidden="true" />
                      Keluar
                    </Button>
                  ) : (
                    <>
                      <Link
                        href="/login"
                        className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-sand-border bg-warm px-4 text-sm font-semibold text-sumi hover:bg-sand"
                      >
                        Masuk
                      </Link>
                      <Link
                        href="/register"
                        className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-terracotta px-4 text-sm font-semibold text-warm hover:bg-terracotta-dark"
                      >
                        Daftar
                      </Link>
                    </>
                  )}
                </div>

                <button
                  ref={menuTriggerRef}
                  type="button"
                  onClick={() => setMobileMenuOpen((v) => !v)}
                  aria-expanded={mobileMenuOpen}
                  aria-label={mobileMenuOpen ? "Tutup menu" : "Buka menu"}
                  className="inline-flex h-11 items-center gap-2 rounded-lg border border-sand-line bg-warm px-3 text-sm font-semibold text-sumi hover:bg-sand md:hidden"
                >
                  {mobileMenuOpen ? (
                    <X className="h-5 w-5" aria-hidden="true" />
                  ) : (
                    <Menu className="h-5 w-5" aria-hidden="true" />
                  )}
                  <span>Menu</span>
                </button>
              </div>
            </>
          ) : (
            <div className="flex items-center gap-2">
              {hasBottomNav ? (
                <nav
                  aria-label="Navigasi akun"
                  className="mr-2 hidden items-center gap-1 md:flex"
                >
                  {roleItems.map((item) => {
                    const active = isNavActive(pathname, item.href);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg px-3.5 text-sm font-semibold transition-colors ${
                          active
                            ? "bg-sumi text-warm"
                            : "text-sumi-muted hover:bg-sand hover:text-sumi"
                        }`}
                      >
                        <NavIcon icon={item.icon} />
                        <span>{item.label}</span>
                      </Link>
                    );
                  })}
                </nav>
              ) : null}
              <NotificationButton />
              <Button variant="outline" size="sm" onClick={handleLogout}>
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">Keluar</span>
              </Button>
            </div>
          )}
        </div>

        {/* Public mobile menu sheet */}
        {mode === "public" && mobileMenuOpen ? (
          <nav
            aria-label="Menu seluler"
            className="border-t border-sand-line bg-warm px-4 py-4 md:hidden"
          >
            <div className="flex flex-col gap-1.5">
              <Link
                href="/"
                className={`flex min-h-[44px] items-center gap-2.5 rounded-lg px-3 text-sm font-semibold ${
                  isNavActive(pathname, "/")
                    ? "bg-sand text-sumi"
                    : "text-sumi-muted hover:bg-sand/60 hover:text-sumi"
                }`}
              >
                <Home className="h-4 w-4" aria-hidden="true" />
                Beranda
              </Link>
              <Link
                href="/explore"
                className={`flex min-h-[44px] items-center gap-2.5 rounded-lg px-3 text-sm font-semibold ${
                  isNavActive(pathname, "/explore")
                    ? "bg-sand text-sumi"
                    : "text-sumi-muted hover:bg-sand/60 hover:text-sumi"
                }`}
              >
                <Compass className="h-4 w-4" aria-hidden="true" />
                Cari Tempat Les
              </Link>
              {user ? (
                <>
                  <Link
                    href={getDashboardPathForRole(user.role)}
                    className="flex min-h-[44px] items-center gap-2.5 rounded-lg px-3 text-sm font-semibold text-sumi hover:bg-sand"
                  >
                    <LayoutDashboard className="h-4 w-4" aria-hidden="true" />
                    Dashboard ({ROLE_LABELS[user.role]})
                  </Link>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="flex min-h-[44px] items-center gap-2.5 rounded-lg px-3 text-left text-sm font-semibold text-danger hover:bg-danger-tint"
                  >
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                    Keluar
                  </button>
                </>
              ) : (
                <div className="mt-2 grid grid-cols-2 gap-2 border-t border-sand-line pt-3">
                  <Link
                    href="/login"
                    className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-sand-border bg-warm px-4 text-sm font-semibold text-sumi"
                  >
                    Masuk
                  </Link>
                  <Link
                    href="/register"
                    className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-terracotta px-4 text-sm font-semibold text-warm"
                  >
                    Daftar
                  </Link>
                </div>
              )}
            </div>
          </nav>
        ) : null}
      </header>

      {/* Sidebar drawer for Provider / Admin */}
      {hasSidebar && mobileMenuOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden" role="presentation">
          <div
            className="fixed inset-0 bg-sumi/55"
            aria-hidden="true"
            onClick={closeMobileMenu}
          />
          <aside
            aria-label="Navigasi dasbor"
            className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col border-r border-sand-line bg-warm p-4"
          >
            <div className="flex items-center justify-between border-b border-sand-line pb-3">
              <TerakoyaLogo variant="full" />
              <button
                type="button"
                onClick={closeMobileMenu}
                aria-label="Tutup menu navigasi"
                className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-sumi hover:bg-sand"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <div className="mt-4 flex-1 space-y-5 overflow-y-auto">
              {groupedSidebarItems.map(({ group, items }) => (
                <div key={group} className="space-y-1">
                  <p className="px-3 text-xs font-semibold text-sumi-stone">
                    {group}
                  </p>
                  {items.map((item) => {
                    const active = isNavActive(pathname, item.href);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        className={`flex min-h-[44px] items-center gap-2.5 rounded-lg px-3 text-sm font-semibold transition-colors ${
                          active
                            ? "border-l-4 border-terracotta bg-sand text-sumi"
                            : "text-sumi-muted hover:bg-sand/60 hover:text-sumi"
                        }`}
                      >
                        <NavIcon icon={item.icon} />
                        <span>{item.label}</span>
                      </Link>
                    );
                  })}
                </div>
              ))}
            </div>
          </aside>
        </div>
      ) : null}

      <div className="flex flex-1">
        {hasSidebar ? (
          <aside
            aria-label="Navigasi dasbor"
            className="hidden w-64 shrink-0 border-r border-sand-line bg-warm p-4 lg:block print:hidden"
          >
            <div className="sticky top-20 space-y-6">
              {user ? (
                <div className="border-b border-sand-line px-3 pb-3">
                  <p className="truncate text-sm font-semibold text-sumi">
                    {user.name}
                  </p>
                  <p className="text-xs text-sumi-stone">
                    {ROLE_LABELS[user.role]}
                  </p>
                </div>
              ) : null}
              {groupedSidebarItems.map(({ group, items }) => (
                <div key={group} className="space-y-1">
                  <p className="px-3 text-xs font-semibold text-sumi-stone">
                    {group}
                  </p>
                  {items.map((item) => {
                    const active = isNavActive(pathname, item.href);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        className={`flex min-h-[44px] items-center gap-2.5 rounded-lg px-3 text-sm font-semibold transition-colors ${
                          active
                            ? "border-l-4 border-terracotta bg-sand text-sumi"
                            : "text-sumi-muted hover:bg-sand/60 hover:text-sumi"
                        }`}
                      >
                        <NavIcon icon={item.icon} />
                        <span>{item.label}</span>
                      </Link>
                    );
                  })}
                </div>
              ))}
            </div>
          </aside>
        ) : null}

        <main
          id="main-content"
          className={`min-w-0 flex-1 ${hasBottomNav ? "pb-24 md:pb-12 print:pb-0" : ""}`}
        >
          {children}
        </main>
      </div>

      {hasBottomNav ? (
        <nav
          aria-label="Navigasi bawah"
          className="pb-safe fixed bottom-0 left-0 right-0 z-30 border-t border-sand-line bg-warm md:hidden print:hidden"
        >
          <div className="flex items-stretch justify-around px-1">
            {roleItems.map((item) => {
              const active = isNavActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex min-h-[56px] min-w-0 flex-1 flex-col items-center justify-center gap-1 px-1 py-2 text-[11px] font-semibold transition-colors ${
                    active ? "text-terracotta-ink" : "text-sumi-muted"
                  }`}
                >
                  <NavIcon icon={item.icon} className="h-5 w-5 shrink-0" />
                  <span className="truncate">{item.mobileLabel ?? item.label}</span>
                </Link>
              );
            })}
          </div>
        </nav>
      ) : null}

      {mode === "public" ? (
        <footer className="border-t border-sand-line bg-sand/60 print:hidden">
          <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-10 sm:px-6 md:flex-row md:items-start md:justify-between">
            <div className="max-w-sm space-y-3">
              <TerakoyaLogo variant="full" />
              <p className="text-sm leading-relaxed text-sumi-muted">
                Platform direktori tempat les lokal, jadwal belajar, dan
                laporan perkembangan anak untuk keluarga dan pengajar di
                Indonesia.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-8 sm:gap-14">
              <div className="space-y-2.5">
                <p className="text-sm font-semibold text-sumi">Navigasi</p>
                <ul className="space-y-2 text-sm text-sumi-muted">
                  <li>
                    <Link
                      href="/"
                      className="inline-flex min-h-[36px] items-center hover:text-sumi hover:underline"
                    >
                      Beranda
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/explore"
                      className="inline-flex min-h-[36px] items-center hover:text-sumi hover:underline"
                    >
                      Cari Tempat Les
                    </Link>
                  </li>
                </ul>
              </div>
              <div className="space-y-2.5">
                <p className="text-sm font-semibold text-sumi">Akun</p>
                <ul className="space-y-2 text-sm text-sumi-muted">
                  <li>
                    <Link
                      href="/login"
                      className="inline-flex min-h-[36px] items-center hover:text-sumi hover:underline"
                    >
                      Masuk
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/register"
                      className="inline-flex min-h-[36px] items-center hover:text-sumi hover:underline"
                    >
                      Daftar Akun
                    </Link>
                  </li>
                </ul>
              </div>
            </div>
          </div>
          <div className="border-t border-sand-line px-4 py-4 text-center text-xs text-sumi-stone sm:px-6">
            Terakoya. Hak cipta dilindungi.
          </div>
        </footer>
      ) : null}
    </div>
  );
}
