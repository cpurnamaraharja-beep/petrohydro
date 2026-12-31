/**
 * PetroHydro v4.0 — Full-Stack REST API Router
 * Shares isomorphic js/hydraulics.js & js/excel-export.js with the PWA frontend.
 */
'use strict';

const Engine = require('../js/hydraulics.js');
const Excel = require('../js/excel-export.js');
const Auth = require('./auth.js');

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body)
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });
    req.on('error', reject);
  });
}

function computeComplianceStatus(r) {
  if (r.NPSH_margin_m < 0 || r.Psuc_abs_bar <= r.Pv_barA || r.suc.v > 1.8 || r.dis.v >= r.dis.ve_ms || r.isSlackLine) {
    return 'FAIL';
  }
  if (r.NPSH_margin_m < 1.0 || r.suc.v > 1.5 || r.suc.v < 0.5 || r.dis.v > 0.8 * r.dis.ve_ms || r.isLongDistance) {
    return 'WARN';
  }
  return 'PASS';
}

function createApiHandler(store) {
  const { db, newId, logAudit } = store;

  function requireAuth(req, res) {
    const hdr = req.headers.authorization || '';
    const token = hdr.startsWith('Bearer ') ? hdr.slice(7).trim() : null;
    const user = Auth.verifyToken(token);
    if (!user) {
      sendJson(res, 401, { error: 'Unauthorized — Bearer JWT token required' });
      return null;
    }
    return user;
  }

  return async function handleApi(req, res, urlObj) {
    const method = req.method;
    const p = urlObj.pathname;

    try {
      // 1. HEALTH CHECK
      if (method === 'GET' && p === '/api/health') {
        const counts = db.prepare('SELECT (SELECT COUNT(*) FROM projects) AS projects, (SELECT COUNT(*) FROM calculations) AS calculations').get();
        return sendJson(res, 200, {
          status: 'ok',
          service: 'PetroHydro Full-Stack API',
          version: '4.0.0',
          engine: 'API 610 / ASME B36.10M / B31.4 / B16.5 / API RP 14E / Crane TP-410',
          db: counts,
          timestamp: new Date().toISOString()
        });
      }

      // 2. AUTH: REGISTER
      if (method === 'POST' && p === '/api/auth/register') {
        const body = await readJsonBody(req);
        const email = String(body.email || '').trim().toLowerCase();
        const fullName = String(body.full_name || '').trim();
        const password = String(body.password || '');
        const role = ['engineer', 'reviewer', 'admin'].includes(body.role) ? body.role : 'engineer';
        if (!email || !fullName || password.length < 6) {
          return sendJson(res, 400, { error: 'email, full_name, and password (>= 6 chars) are required' });
        }
        const exists = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
        if (exists) return sendJson(res, 409, { error: 'Email already registered' });

        const id = newId('usr');
        db.prepare('INSERT INTO users (id, email, full_name, role, password_hash) VALUES (?, ?, ?, ?, ?)')
          .run(id, email, fullName, role, Auth.hashPassword(password));
        logAudit(id, 'REGISTER', 'user', id, { email, role });
        const token = Auth.signToken({ sub: id, email, role, full_name: fullName });
        return sendJson(res, 201, { token, user: { id, email, full_name: fullName, role } });
      }

      // 3. AUTH: LOGIN
      if (method === 'POST' && p === '/api/auth/login') {
        const body = await readJsonBody(req);
        const email = String(body.email || '').trim().toLowerCase();
        const password = String(body.password || '');
        const user = db.prepare('SELECT id, email, full_name, role, password_hash FROM users WHERE email = ?').get(email);
        if (!user || !Auth.verifyPassword(password, user.password_hash)) {
          return sendJson(res, 401, { error: 'Invalid email or password' });
        }
        const token = Auth.signToken({ sub: user.id, email: user.email, role: user.role, full_name: user.full_name });
        return sendJson(res, 200, {
          token,
          user: { id: user.id, email: user.email, full_name: user.full_name, role: user.role }
        });
      }

      // 4. AUTH: PROFILE
      if (method === 'GET' && p === '/api/auth/me') {
        const user = requireAuth(req, res);
        if (!user) return;
        return sendJson(res, 200, { user: { id: user.sub, email: user.email, full_name: user.full_name, role: user.role } });
      }

      // 5. STATELESS HYDRAULIC COMPUTE API
      if (method === 'POST' && p === '/api/hydraulics/calculate') {
        const body = await readJsonBody(req);
        if (!body || typeof body.Q_m3h !== 'number' || body.Q_m3h <= 0) {
          return sendJson(res, 400, { error: 'Valid numeric Q_m3h (> 0) is required' });
        }
        const result = Engine.evaluateSystem(body);
        return sendJson(res, 200, {
          compliance_status: computeComplianceStatus(result),
          result
        });
      }

      // 6. STATELESS SERVER-SIDE EXCEL (.xlsx) EXPORT API
      if (method === 'POST' && p === '/api/hydraulics/export-xlsx') {
        const body = await readJsonBody(req);
        const result = Engine.evaluateSystem(body.input || body);
        const meta = body.meta || { project: 'PetroHydro', tag: 'P-101', rev: 'Rev. 0', fluidName: 'Crude Oil' };
        const bytes = Excel.generatePetroHydroWorkbook(result, meta);
        const safeTag = String(meta.tag || 'P-101').replace(/[^a-zA-Z0-9_-]/g, '_');
        res.writeHead(200, {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="PetroHydro_${safeTag}.xlsx"`,
          'Content-Length': bytes.length
        });
        return res.end(Buffer.from(bytes));
      }

      // 7. PROJECTS: LIST & CREATE (Auth Required)
      if (p === '/api/projects') {
        const user = requireAuth(req, res);
        if (!user) return;

        if (method === 'GET') {
          const rows = db.prepare(`
            SELECT p.*, COUNT(c.id) AS calculation_count
            FROM projects p
            LEFT JOIN calculations c ON c.project_id = p.id
            GROUP BY p.id
            ORDER BY p.updated_at DESC
          `).all();
          return sendJson(res, 200, { projects: rows });
        }

        if (method === 'POST') {
          const body = await readJsonBody(req);
          const code = String(body.code || '').trim().toUpperCase();
          const name = String(body.name || '').trim();
          if (!code || !name) return sendJson(res, 400, { error: 'Project code and name are required' });

          const id = newId('prj');
          db.prepare('INSERT INTO projects (id, code, name, client_name, location, owner_id) VALUES (?, ?, ?, ?, ?, ?)')
            .run(id, code, name, String(body.client_name || ''), String(body.location || ''), user.sub);
          logAudit(user.sub, 'CREATE', 'project', id, { code, name });
          const created = db.prepare('SELECT * FROM projects WHERE id = ?').get(id);
          return sendJson(res, 201, { project: created });
        }
      }

      // 8. PROJECT CALCULATIONS: LIST & UPSERT WITH REVISION HISTORY
      const prjCalcMatch = p.match(/^\/api\/projects\/([^/]+)\/calculations$/);
      if (prjCalcMatch) {
        const user = requireAuth(req, res);
        if (!user) return;
        const projectId = prjCalcMatch[1];
        const prj = db.prepare('SELECT id, name FROM projects WHERE id = ?').get(projectId);
        if (!prj) return sendJson(res, 404, { error: 'Project not found' });

        if (method === 'GET') {
          const items = db.prepare(`
            SELECT id, project_id, pump_tag, title, revision, unit_system, fluid_name, compliance_status, updated_at
            FROM calculations WHERE project_id = ? ORDER BY updated_at DESC
          `).all(projectId);
          return sendJson(res, 200, { calculations: items });
        }

        if (method === 'POST') {
          const body = await readJsonBody(req);
          const pumpTag = String(body.pump_tag || '').trim();
          const title = String(body.title || pumpTag).trim();
          const revision = String(body.revision || 'Rev. 0 (IFA)').trim();
          const fluidName = String(body.fluid_name || 'Custom Fluid');
          const unitSystem = body.unit_system === 'US' ? 'US' : 'SI';
          if (!pumpTag || !body.input) return sendJson(res, 400, { error: 'pump_tag and input payload are required' });

          const result = Engine.evaluateSystem(body.input);
          const compliance = computeComplianceStatus(result);
          const inputJson = JSON.stringify(body.input);
          const resultJson = JSON.stringify(result);

          const existing = db.prepare('SELECT id FROM calculations WHERE project_id = ? AND pump_tag = ?').get(projectId, pumpTag);
          let calcId;
          if (existing) {
            calcId = existing.id;
            db.prepare(`
              UPDATE calculations
              SET title = ?, revision = ?, unit_system = ?, fluid_name = ?, input_json = ?, result_json = ?,
                  compliance_status = ?, updated_by = ?, updated_at = datetime('now')
              WHERE id = ?
            `).run(title, revision, unitSystem, fluidName, inputJson, resultJson, compliance, user.sub, calcId);
          } else {
            calcId = newId('calc');
            db.prepare(`
              INSERT INTO calculations
                (id, project_id, pump_tag, title, revision, unit_system, fluid_name, input_json, result_json, compliance_status, created_by, updated_by)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `).run(calcId, projectId, pumpTag, title, revision, unitSystem, fluidName, inputJson, resultJson, compliance, user.sub, user.sub);
          }

          // Immutable engineering revision snapshot
          const revId = newId('rev');
          db.prepare(`
            INSERT INTO calculation_revisions (id, calculation_id, revision_label, change_note, input_json, result_json, created_by)
            VALUES (?, ?, ?, ?, ?, ?, ?)
          `).run(revId, calcId, revision, String(body.change_note || ''), inputJson, resultJson, user.sub);

          logAudit(user.sub, existing ? 'UPDATE' : 'CREATE', 'calculation', calcId, { pump_tag: pumpTag, revision, compliance });
          return sendJson(res, existing ? 200 : 201, {
            id: calcId,
            revision_id: revId,
            compliance_status: compliance,
            result
          });
        }
      }

      // 9. SINGLE CALCULATION: GET / DELETE / EXPORT XLSX
      const calcExportMatch = p.match(/^\/api\/calculations\/([^/]+)\/export-xlsx$/);
      if (calcExportMatch && method === 'GET') {
        const user = requireAuth(req, res);
        if (!user) return;
        const row = db.prepare(`
          SELECT c.*, p.name AS project_name FROM calculations c
          JOIN projects p ON p.id = c.project_id
          WHERE c.id = ?
        `).get(calcExportMatch[1]);
        if (!row) return sendJson(res, 404, { error: 'Calculation not found' });

        const result = JSON.parse(row.result_json);
        const bytes = Excel.generatePetroHydroWorkbook(result, {
          project: row.project_name,
          tag: row.pump_tag,
          rev: row.revision,
          fluidName: row.fluid_name
        });
        const safeTag = row.pump_tag.replace(/[^a-zA-Z0-9_-]/g, '_');
        res.writeHead(200, {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="PetroHydro_${safeTag}.xlsx"`,
          'Content-Length': bytes.length
        });
        return res.end(Buffer.from(bytes));
      }

      const calcMatch = p.match(/^\/api\/calculations\/([^/]+)$/);
      if (calcMatch) {
        const user = requireAuth(req, res);
        if (!user) return;
        const calcId = calcMatch[1];

        if (method === 'GET') {
          const row = db.prepare('SELECT * FROM calculations WHERE id = ?').get(calcId);
          if (!row) return sendJson(res, 404, { error: 'Calculation not found' });
          const revisions = db.prepare(
            'SELECT id, revision_label, change_note, created_by, created_at FROM calculation_revisions WHERE calculation_id = ? ORDER BY created_at DESC'
          ).all(calcId);
          return sendJson(res, 200, {
            calculation: {
              ...row,
              input: JSON.parse(row.input_json),
              result: JSON.parse(row.result_json)
            },
            revisions
          });
        }

        if (method === 'DELETE') {
          const row = db.prepare('SELECT id, pump_tag FROM calculations WHERE id = ?').get(calcId);
          if (!row) return sendJson(res, 404, { error: 'Calculation not found' });
          db.prepare('DELETE FROM calculations WHERE id = ?').run(calcId);
          logAudit(user.sub, 'DELETE', 'calculation', calcId, { pump_tag: row.pump_tag });
          return sendJson(res, 200, { deleted: true, id: calcId });
        }
      }

      // 10. OFFLINE-FIRST BATCH SYNC ENDPOINT
      if (method === 'POST' && p === '/api/sync/batch') {
        const user = requireAuth(req, res);
        if (!user) return;
        const body = await readJsonBody(req);
        const items = Array.isArray(body.items) ? body.items : [];
        const synced = [];
        for (const item of items) {
          if (!item.project_id || !item.pump_tag || !item.input) continue;
          const result = Engine.evaluateSystem(item.input);
          const compliance = computeComplianceStatus(result);
          const existing = db.prepare('SELECT id FROM calculations WHERE project_id = ? AND pump_tag = ?')
            .get(item.project_id, item.pump_tag);
          const calcId = existing ? existing.id : newId('calc');
          if (existing) {
            db.prepare(`
              UPDATE calculations SET title=?, revision=?, unit_system=?, fluid_name=?, input_json=?, result_json=?,
              compliance_status=?, updated_by=?, updated_at=datetime('now') WHERE id=?
            `).run(item.title || item.pump_tag, item.revision || 'Rev. 0', item.unit_system || 'SI',
              item.fluid_name || 'Crude Oil', JSON.stringify(item.input), JSON.stringify(result), compliance, user.sub, calcId);
          } else {
            db.prepare(`
              INSERT INTO calculations (id, project_id, pump_tag, title, revision, unit_system, fluid_name, input_json, result_json, compliance_status, created_by, updated_by)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `).run(calcId, item.project_id, item.pump_tag, item.title || item.pump_tag, item.revision || 'Rev. 0',
              item.unit_system || 'SI', item.fluid_name || 'Crude Oil', JSON.stringify(item.input), JSON.stringify(result), compliance, user.sub, user.sub);
          }
          synced.push({ client_id: item.client_id || null, id: calcId, pump_tag: item.pump_tag, compliance_status: compliance });
        }
        return sendJson(res, 200, { synced_count: synced.length, synced });
      }

      return sendJson(res, 404, { error: `Route not found: ${method} ${p}` });
    } catch (err) {
      if (err.message === 'INVALID_JSON') return sendJson(res, 400, { error: 'Invalid JSON request body' });
      if (err.message === 'PAYLOAD_TOO_LARGE') return sendJson(res, 413, { error: 'Payload too large' });
      console.error('[API ERROR]', err);
      return sendJson(res, 500, { error: 'Internal server error' });
    }
  };
}

module.exports = { createApiHandler };
