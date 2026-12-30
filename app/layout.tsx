import type { Metadata, Viewport } from "next";
import PwaManager from "@/components/PwaManager";
import "./globals.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#b91c1c" },
    { media: "(prefers-color-scheme: dark)", color: "#090e1a" },
  ],
};

export const metadata: Metadata = {
  title: "SILOG Control Tower — Sistem Reward & Punishment OTIF Non-Semen",
  description:
    "Dashboard Control Tower untuk verifikasi RCA, penilaian kinerja driver lintas armada (Internal & Mitra), serta perhitungan Reward & Punishment OTIF Non-Semen di PT Semen Indonesia Logistik.",
  applicationName: "SILOG OTIF",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "SILOG OTIF",
  },
  formatDetection: {
    telephone: false,
  },
  icons: {
    icon: [
      { url: "/icons/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: [
      { url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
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
        <PwaManager />
      </body>
    </html>
  );
}
