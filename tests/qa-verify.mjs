#!/usr/bin/env node
/**
 * PetroHydro v3.0 — Automated Engineering & Excel (.xlsx) QA Verification Suite
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const E = require('../js/hydraulics.js');
const X = require('../js/excel-export.js');

let passed = 0;
let failed = 0;

function assert(cond, label, detail = '') {
  if (cond) {
    console.log(`  [PASS] ${label}${detail ? ' — ' + detail : ''}`);
    passed++;
  } else {
    console.error(`  [FAIL] ${label}${detail ? ' — ' + detail : ''}`);
    failed++;
  }
}

console.log('=== PetroHydro v3.0 Automated QA Suite ===');

// 1. Crane TP-410 Turbulent Water (Re=229,054, eps/D=0.000292 -> exact Colebrook f = 0.01740)
const t1 = E.calcPipeSegment(100 / 3600, 100, 0.1541, 0.000045, 998, 0.001, 0, 0, 100);
const err1 = Math.abs(t1.f - 0.01740) / 0.01740 * 100;
assert(t1.regime === 'Turbulen' && err1 < 0.1, 'Crane TP-410 Turbulent Water (6" Sch 40)', `f=${t1.f.toFixed(5)} (exact=0.01740), err=${err1.toFixed(4)}%`);

// 2. Laminar Heavy Crude Oil
const t2 = E.calcPipeSegment(15 / 3600, 100, 0.1023, 0.000045, 945, 0.15, 0, 0, 100);
const exactF2 = 64 / t2.Re;
assert(t2.regime === 'Laminar' && Math.abs(t2.f - exactF2) < 1e-9, 'Laminar Heavy Crude (f = 64/Re)', `Re=${t2.Re.toFixed(1)}, f=${t2.f.toFixed(5)}`);

// 3. Colebrook-White Residual < 1e-8
const f3 = E.solveFrictionFactor(1e6, 0.0002);
const res3 = Math.abs((1 / Math.sqrt(f3)) - (-2 * Math.log10(0.0002 / 3.7 + 2.51 / (1e6 * Math.sqrt(f3)))));
assert(res3 < 1e-8, 'Colebrook-White Newton-Raphson Convergence', `residual=${res3.toExponential(2)}`);

// 4. Long-Distance 5 km Pipeline + High Point + Surge + ASME B16.5
const r5km = E.evaluateSystem({
  unitSys: 'SI', Q_m3h: 320, temp_C: 42, rho_kgm3: 860, visc_cP: 12, Pv_barA: 0.25, Patm_barA: 1.013,
  bulkModulus_GPa: 1.45, P1_barG: 0.8, P2_barG: 6.0, Z1_m: 6, Z2_m: 15, Zp_m: 0,
  enableHighPoint: true, Zhigh_m: 48, Lhigh_m: 2800, NPSHr_m: 4.5, effP: 0.75, effM: 0.94, marginPct: 10, cFactor: 100,
  Ls_m: 35, Ld_m: 5000, npsS: '12', schS: '40', npsD: '10', schD: '40', idS_mm: 303.3, idD_mm: 254.6,
  epsS_mm: 0.045, epsD_mm: 0.045, sumKS: 3, sumKD: 6, dpEqS_bar: 0, dpCV_bar: 1.2, dpEqD_bar: 0.4
});
assert(r5km.isLongDistance === true, 'Long-Distance Flag (>1 km)', `Ld=${r5km.Ld_m} m`);
const hFromTotalEq = r5km.dis.f * (r5km.dis.L_total_eq_m / (r5km.idD_mm / 1000)) * r5km.dis.vHead;
const hSumFricMinor = r5km.dis.hf + r5km.dis.hm;
assert(Math.abs(hFromTotalEq - hSumFricMinor) < 1e-9, 'Actual + Equivalent Length Hydraulic Identity (L_tot,eq)', `L_act=${r5km.dis.L_actual_m} m, L_eq=${r5km.dis.L_eq_fittings_m.toFixed(1)} m, L_tot=${r5km.dis.L_total_eq_m.toFixed(1)} m (+${r5km.dis.eqRatioPct.toFixed(2)}%)`);
assert(r5km.TDH_m > 100 && r5km.Pshutoff_barG > r5km.Pdis_barG, 'Long-Distance TDH & Shut-off Pressure', `TDH=${r5km.TDH_m.toFixed(1)} m, Pshut=${r5km.Pshutoff_barG.toFixed(1)} bar(g), Flange=${r5km.flangeRec.cls}`);
assert(r5km.surge.dpSurge_bar > 5 && r5km.curvePoints.length === 16, 'Joukowsky Surge & 16-pt Exact System Curve', `ΔP_surge=${r5km.surge.dpSurge_bar.toFixed(1)} bar`);

// 5. Excel (.xlsx) Export Generation
const xlsxBytes = X.generatePetroHydroWorkbook(r5km, {
  project: 'Main Oil Line (MOL) 5 km',
  tag: 'P-501A/B',
  rev: 'Rev. 0 (IFA)',
  fluidName: 'Medium Crude Oil (28° API)',
  fitsS: { elb90: 2, elb45: 0, teeT: 1, teeB: 0, gate: 1, ball: 0, str: 1, ent: 1 },
  fitsD: { elb90: 6, elb45: 2, teeT: 1, teeB: 1, chk: 1, gate: 2, globe: 0, exit: 1 }
});
const outPath = path.resolve(process.cwd(), 'tests', 'sample_5km_export.xlsx');
fs.writeFileSync(outPath, xlsxBytes);
assert(xlsxBytes[0] === 0x50 && xlsxBytes[1] === 0x4B, 'Generated .xlsx Valid PKZip Signature', `${(xlsxBytes.length / 1024).toFixed(1)} KB -> ${outPath}`);

console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
