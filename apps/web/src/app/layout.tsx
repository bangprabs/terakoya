import type { Metadata } from "next";
import { Fraunces, Plus_Jakarta_Sans } from "next/font/google";
import { AuthProvider } from "@/lib/auth-context";
import "./globals.css";

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-plus-jakarta",
  display: "swap",
});

const fraunces = Fraunces({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-fraunces",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Terakoya | Les Lokal Tepercaya & Pemantauan Belajar Anak",
    template: "%s | Terakoya",
  },
  description:
    "Temukan tempat les lokal di sekitar Anda, lihat jadwal dan biaya transparan, serta pantau kehadiran dan laporan belajar anak.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="id"
      className={`${plusJakartaSans.variable} ${fraunces.variable}`}
    >
      <body className="font-sans text-sumi bg-washi antialiased">
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
