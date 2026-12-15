import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SILOG Control Tower — Sistem Reward & Punishment OTIF Non-Semen",
  description:
    "Dashboard Control Tower untuk verifikasi RCA, penilaian kinerja driver lintas armada (Internal & Mitra), serta perhitungan Reward & Punishment OTIF Non-Semen di PT Semen Indonesia Logistik.",
};

const themeInitScript = `(function(){try{var t=localStorage.getItem('otif-theme');var dark=t==='dark'||(!t&&window.matchMedia('(prefers-color-scheme: dark)').matches);if(dark)document.documentElement.classList.add('dark');}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="antialiased bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 transition-colors">
        {children}
      </body>
    </html>
  );
}
