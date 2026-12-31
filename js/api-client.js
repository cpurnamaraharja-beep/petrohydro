/**
 * PetroHydro v4.0 — Frontend REST API Client & Offline-First Sync Queue
 * Automatically queues writes in localStorage when offline and flushes to
 * POST /api/sync/batch once connectivity & backend API are available.
 */
(function (global) {
  'use strict';

  const TOKEN_KEY = 'petrohydro_jwt_token';
  const QUEUE_KEY = 'petrohydro_offline_sync_queue';

  function createApiClient(baseUrl = '') {
    let token = typeof localStorage !== 'undefined' ? localStorage.getItem(TOKEN_KEY) : null;

    function setToken(t) {
      token = t;
      if (typeof localStorage !== 'undefined') {
        if (t) localStorage.setItem(TOKEN_KEY, t);
        else localStorage.removeItem(TOKEN_KEY);
      }
    }

    async function request(path, options = {}) {
      const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch(`${baseUrl}${path}`, { ...options, headers });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({ error: res.statusText }));
        throw new Error(errBody.error || `HTTP ${res.status}`);
      }
      const ct = res.headers.get('content-type') || '';
      return ct.includes('application/json') ? res.json() : res.arrayBuffer();
    }

    function getQueue() {
      if (typeof localStorage === 'undefined') return [];
      try { return JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]'); } catch { return []; }
    }

    function enqueueOffline(item) {
      const q = getQueue();
      q.push({ ...item, client_id: `q_${Date.now()}`, queued_at: new Date().toISOString() });
      if (typeof localStorage !== 'undefined') localStorage.setItem(QUEUE_KEY, JSON.stringify(q));
      return q.length;
    }

    async function flushOfflineQueue() {
      const q = getQueue();
      if (!q.length || !token || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        return { synced_count: 0 };
      }
      const resp = await request('/api/sync/batch', {
        method: 'POST',
        body: JSON.stringify({ items: q })
      });
      if (typeof localStorage !== 'undefined') localStorage.setItem(QUEUE_KEY, '[]');
      return resp;
    }

    return {
      setToken,
      getToken: () => token,
      health: () => request('/api/health'),
      register: async (email, full_name, password) => {
        const data = await request('/api/auth/register', { method: 'POST', body: JSON.stringify({ email, full_name, password }) });
        setToken(data.token);
        return data;
      },
      login: async (email, password) => {
        const data = await request('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
        setToken(data.token);
        return data;
      },
      listProjects: () => request('/api/projects'),
      createProject: (payload) => request('/api/projects', { method: 'POST', body: JSON.stringify(payload) }),
      saveCalculation: async (projectId, payload) => {
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          const pending = enqueueOffline({ project_id: projectId, ...payload });
          return { queued: true, pending };
        }
        return request(`/api/projects/${encodeURIComponent(projectId)}/calculations`, {
          method: 'POST',
          body: JSON.stringify(payload)
        });
      },
      getCalculation: (calcId) => request(`/api/calculations/${encodeURIComponent(calcId)}`),
      enqueueOffline,
      flushOfflineQueue
    };
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { createApiClient };
  } else {
    global.PetroHydroAPI = createApiClient('');
  }
})(typeof window !== 'undefined' ? window : globalThis);
