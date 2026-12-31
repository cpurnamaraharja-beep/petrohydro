# PetroHydro v3.0 — Oil & Gas Pump & Piping Hydraulic Calculator

Kalkulator Hidrolik Pompa & Pipa Migas berbasis standar internasional yang berjalan **100% Offline (PWA & Standalone HTML)** maupun **Online (GitHub Pages)**.

## Standar Engineering
- **API 610 (12th Ed.)** — TDH Normal/Rated, Shut-off Pressure, & Table 11 Motor Sizing
- **ASME B36.10M / B36.19M** — Database dimensi pipa NPS 1"–36" (Sch 10S, 40, 80, 160, XXS)
- **ASME B31.4** — Pipa jarak jauh (> 1 km), cek profil puncak bukit (*High Point / Slack-Line HGL*) & estimasi *Joukowsky Water Hammer / Surge*
- **ASME B16.5** — Rekomendasi minimum *Flange Rating Class* (150# – 2500#) berdasarkan tekanan *shut-off*
- **API RP 14E** — Batas kecepatan erosional ($V_e = C / \sqrt{\rho}$)
- **Crane TP-410** — Koefisien minor fittings ($\Sigma K$) & Darcy-Weisbach / Colebrook-White (`< 1e-8`)
- **HI 9.6.1** — Evaluasi NPSHa vs NPSHr & margin kavitasi

## Fitur Utama
1. **Mode Offline & Online**: Zero external CDN, Service Worker (`sw.js`), Web App Manifest (`manifest.webmanifest`), `localStorage` Save/Load, Export/Import `.json`, serta single-file `dist/petrohydro-offline.html`.
2. **Export Excel (`.xlsx`) dengan 149 Live Formulas**:
   - `Hydraulic_Calc_Sheet`: Input biru yang bisa diedit ulang langsung di Excel, seluruh rumus hidrolik hidup (`=PI()`, `=LOG10()`, `=IF()`), kolom Standar, serta hasil audit `PASS/WARN/FAIL`.
   - `System_Curve_Data`: Tabel 0%–150% flow terhubung dengan live formula.
   - `Standards_&_Basis`: Tabel acuan standar & persamaan engineering.
3. **Dukungan Pipa Jarak Jauh (> 1 km)**: Satuan `m` / `km` (`ft` / `mi` pada US Oilfield), fitur **High Point ($Z_{high}, L_{high}$)** dengan visualisasi puncak di P&ID SVG, estimasi *surge*, dan rekomendasi *flange class*.

## Menjalankan QA & Build Lokal
```bash
node tests/qa-verify.mjs
node scripts/build-standalone.mjs
```
