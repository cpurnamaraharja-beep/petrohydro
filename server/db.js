/**
 * PetroHydro v4.0 — SQLite Database Layer (Built-in Node 22 node:sqlite)
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

function createDatabase(dbPath) {
  const resolved = dbPath === ':memory:' ? ':memory:' : path.resolve(dbPath);
  if (resolved !== ':memory:') {
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
  }
  const db = new DatabaseSync(resolved);
  const schemaSql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  db.exec(schemaSql);

  function newId(prefix) {
    return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
  }

  function logAudit(userId, action, entityType, entityId, detail = {}) {
    db.prepare(
      'INSERT INTO audit_logs (user_id, action, entity_type, entity_id, detail_json) VALUES (?, ?, ?, ?, ?)'
    ).run(userId || null, action, entityType, entityId, JSON.stringify(detail));
  }

  return { db, newId, logAudit };
}

module.exports = { createDatabase };
