#!/usr/bin/env node
/**
 * PetroHydro v4.0 — End-to-End Full-Stack REST API & SQLite Integration Tests
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createAppServer } = require('../server/server.js');

const { server } = createAppServer({ dbPath: ':memory:' });

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();
const BASE = `http://127.0.0.1:${port}`;

const SAMPLE_INPUT = {
  unitSys: 'SI', Q_m3h: 320, temp_C: 42, rho_kgm3: 860, visc_cP: 12, Pv_barA: 0.25, Patm_barA: 1.013,
  bulkModulus_GPa: 1.45, P1_barG: 0.8, P2_barG: 6.0, Z1_m: 6, Z2_m: 15, Zp_m: 0,
  enableHighPoint: true, Zhigh_m: 48, Lhigh_m: 2800, NPSHr_m: 4.5, effP: 0.75, effM: 0.94, marginPct: 10, cFactor: 100,
  Ls_m: 35, Ld_m: 5000, npsS: '12', schS: '40', npsD: '10', schD: '40', idS_mm: 303.3, idD_mm: 254.6,
  epsS_mm: 0.045, epsD_mm: 0.045, sumKS: 3, sumKD: 6, dpEqS_bar: 0, dpCV_bar: 1.2, dpEqD_bar: 0.4
};

async function api(path, opts = {}) {
  const res = await fetch(`${BASE}${path}`, opts);
  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('application/json') ? await res.json() : Buffer.from(await res.arrayBuffer());
  return { status: res.status, data };
}

try {
  console.log('=== PetroHydro v4.0 Full-Stack API Integration Tests ===');

  // 1. Health
  const h = await api('/api/health');
  assert.equal(h.status, 200);
  assert.equal(h.data.status, 'ok');
  console.log('  [PASS] GET /api/health');

  // 2. Register & Login JWT
  const reg = await api('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'lead.process@migas.co.id', full_name: 'Budi Santoso', password: 'Password123!' })
  });
  assert.equal(reg.status, 201);
  assert.ok(reg.data.token);
  const authHdr = { 'Content-Type': 'application/json', Authorization: `Bearer ${reg.data.token}` };
  console.log('  [PASS] POST /api/auth/register (JWT issued)');

  // 3. Create Project
  const prj = await api('/api/projects', {
    method: 'POST',
    headers: authHdr,
    body: JSON.stringify({ code: 'MOL-2026', name: 'Main Oil Line Export 5 km', client_name: 'Pertamina EP', location: 'Kalimantan' })
  });
  assert.equal(prj.status, 201);
  const projectId = prj.data.project.id;
  console.log(`  [PASS] POST /api/projects (${projectId})`);

  // 4. Save Calculation (Rev. 0) + Update (Rev. 1) -> verify 2 immutable revisions
  const c0 = await api(`/api/projects/${projectId}/calculations`, {
    method: 'POST',
    headers: authHdr,
    body: JSON.stringify({ pump_tag: 'P-501A/B', title: 'MOL Export Pump', revision: 'Rev. 0 (IFA)', fluid_name: 'Medium Crude Oil', input: SAMPLE_INPUT })
  });
  assert.equal(c0.status, 201);
  const calcId = c0.data.id;

  const c1 = await api(`/api/projects/${projectId}/calculations`, {
    method: 'POST',
    headers: authHdr,
    body: JSON.stringify({ pump_tag: 'P-501A/B', title: 'MOL Export Pump', revision: 'Rev. 1 (IFC)', change_note: 'Updated flow 350 m3/h', fluid_name: 'Medium Crude Oil', input: { ...SAMPLE_INPUT, Q_m3h: 350 } })
  });
  assert.equal(c1.status, 200);
  const detail = await api(`/api/calculations/${calcId}`, { headers: authHdr });
  assert.equal(detail.data.revisions.length, 2);
  console.log(`  [PASS] POST & GET /api/calculations (${detail.data.revisions.length} immutable revisions)`);

  // 5. Export Excel (.xlsx) directly from saved DB record
  const xlsx = await api(`/api/calculations/${calcId}/export-xlsx`, { headers: { Authorization: `Bearer ${reg.data.token}` } });
  assert.equal(xlsx.status, 200);
  assert.equal(xlsx.data[0], 0x50);
  assert.equal(xlsx.data[1], 0x4B);
  console.log(`  [PASS] GET /api/calculations/:id/export-xlsx (${(xlsx.data.length / 1024).toFixed(1)} KB valid .xlsx)`);

  // 6. Offline Batch Sync
  const sync = await api('/api/sync/batch', {
    method: 'POST',
    headers: authHdr,
    body: JSON.stringify({
      items: [{ client_id: 'offline_1', project_id: projectId, pump_tag: 'P-502A/B', revision: 'Rev. 0', input: SAMPLE_INPUT }]
    })
  });
  assert.equal(sync.status, 200);
  assert.equal(sync.data.synced_count, 1);
  console.log('  [PASS] POST /api/sync/batch (Offline-First sync)');

  console.log('\nAll 6 Full-Stack API Integration Tests PASSED!');
} finally {
  server.close();
}
