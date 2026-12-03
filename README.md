# SILOG Control Tower — Sistem Reward & Punishment OTIF Non-Semen

Aplikasi web dashboard untuk mendukung pengelolaan kinerja driver lintas armada (Internal PT SILOG & Vendor/Mitra), verifikasi Root Cause Analysis (RCA), *leaderboard* kinerja, serta perhitungan otomatis *Reward & Punishment* berbasis periode *cutoff* (tanggal 16 s/d 15 bulan berikutnya).

## Fitur Utama
1. **Overview OTIF & Grafik Analitik:** Memantau OTIF Kirim (On-Time), In-Full, True OTIF, total kasus *Driver Fault*, estimasi pencairan tanggal 21, grafik perbandingan antar-vendor, dan Diagram Pareto RCA.
2. **Import Excel PT SILOG Otomatis:** Langsung membaca sheet `DATA` dari file `OTIF_NON SEMEN_*.xlsx`, menormalisasi 13 RCA resmi, membersihkan anomali RCA pada shipment ONTIME, serta menerapkan rumus *auto-fallback* `((KM/20)+(KM/100*2))` jika `Std. Waktu` kosong/0.
3. **Antrean Verifikasi RCA (Tim Control Tower):** Verifikasi klasifikasi *Driver Fault* vs *Non-Driver Fault*, unggah foto/bukti GPS ke Supabase Storage, dan hitung ulang nominal R&P secara instan.
4. **Leaderboard & Rekap R&P (Tim MD):** Filter armada Internal vs Mitra, *toggle* simulasi tarif Slide 12 vs Slide 7, mekanisme *Zero-Floor*, eskalasi pembinaan/SP/SLA Vendor, dan ekspor CSV siap bayar.

## Langkah Instalasi & Deploy

### 1. Setup Database Supabase
1. Buat proyek baru di [supabase.com](https://supabase.com) (region Singapore).
2. Buka **SQL Editor** -> **New Query**, jalankan seluruh isi file `supabase/schema.sql`.
3. Buka **Storage** -> buat bucket publik bernama `rca-evidence` (izinkan `INSERT` & `SELECT` pada policy untuk tahap prototipe).
4. Salin **Project URL** dan **`anon` public key** dari menu **Project Settings -> API**.

### 2. Jalankan Lokal di Antigravity / VS Code
```bash
npm install
```
Buat file `.env.local` (salin dari `.env.example`):
```env
NEXT_PUBLIC_SUPABASE_URL=https://xxxxxxxxxxxx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```
Lalu jalankan server lokal:
```bash
npm run dev
```
Buka `http://localhost:3000`, masuk ke tab **Import Excel**, dan unggah file `OTIF_NON SEMEN_*.xlsx`.

### 3. Upload ke GitHub & Deploy ke Vercel
```bash
git init
git add .
git commit -m "Initial commit: SILOG OTIF Reward & Punishment Dashboard"
git branch -M main
git remote add origin https://github.com/USERNAME_KAMU/silog-otif-dashboard.git
git push -u origin main
```
Di [vercel.com](https://vercel.com), klik **Add New -> Project**, pilih repository GitHub tersebut, tambahkan `NEXT_PUBLIC_SUPABASE_URL` dan `NEXT_PUBLIC_SUPABASE_ANON_KEY` di bagian **Environment Variables**, lalu klik **Deploy**.
