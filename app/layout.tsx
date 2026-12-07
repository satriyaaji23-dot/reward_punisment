import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SILOG Control Tower — Sistem Reward & Punishment OTIF Non-Semen",
  description:
    "Dashboard Control Tower untuk verifikasi RCA, penilaian kinerja driver lintas armada (Internal & Mitra), serta perhitungan Reward & Punishment OTIF Non-Semen di PT Semen Indonesia Logistik.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <body className="antialiased bg-slate-50 text-slate-900">{children}</body>
    </html>
  );
}
