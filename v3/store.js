/* Storage interface. The app only talks to STORE; adapters can be swapped (local now, hosted later).
   Local: one JSON blob per shop under 'c3:s:<tenant>', big files (uploaded forms, photos) in IndexedDB. */
(function () {
  'use strict';
  const P = 'c3:';
  const LocalAdapter = {
    name: 'local',
    tenants() { try { return JSON.parse(localStorage.getItem(P + 'tenants') || '[]'); } catch (e) { return []; } },
    setTenants(a) { localStorage.setItem(P + 'tenants', JSON.stringify(a)); },
    current() { return localStorage.getItem(P + 'cur') || ''; },
    setCurrent(t) { localStorage.setItem(P + 'cur', t); },
    load(t) { try { return JSON.parse(localStorage.getItem(P + 's:' + t) || 'null'); } catch (e) { return null; } },
    save(t, s) { localStorage.setItem(P + 's:' + t, JSON.stringify(s)); },
    remove(t) { localStorage.removeItem(P + 's:' + t); },
    getMeta(k, d) { try { const v = localStorage.getItem(P + 'm:' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    setMeta(k, v) { localStorage.setItem(P + 'm:' + k, JSON.stringify(v)); }
  };
  // IndexedDB file store (per tenant key prefix)
  function idb() {
    return new Promise((res, rej) => { const r = indexedDB.open('c3-files', 1); r.onupgradeneeded = () => r.result.createObjectStore('f'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  }
  async function fput(k, v) { const db = await idb(); return new Promise((res, rej) => { const tx = db.transaction('f', 'readwrite'); tx.objectStore('f').put(v, k); tx.oncomplete = () => res(true); tx.onerror = () => rej(tx.error); }); }
  async function fget(k) { const db = await idb(); return new Promise((res, rej) => { const tx = db.transaction('f', 'readonly'); const r = tx.objectStore('f').get(k); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }

  // Hosted sync adapter (our separate sync script, optional, off until the owner turns it on). Never the old live backend.
  const Hosted = {
    cfg() { return LocalAdapter.getMeta('sync', null); },
    on() { const c = this.cfg(); return !!(c && c.url && c.tenant && c.secret); },
    async call(body, ms) {
      const c = this.cfg(); if (!c) throw new Error('sync off');
      const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms || 20000);
      try {
        const r = await fetch(c.url, { method: 'POST', body: JSON.stringify(Object.assign({ tenant: c.tenant, secret: c.secret }, body)), headers: { 'Content-Type': 'text/plain;charset=utf-8' }, signal: ctl.signal });
        return await r.json();
      } finally { clearTimeout(t); }
    },
    async push(state) { const r = await this.call({ action: 'push', base: LocalAdapter.getMeta('syncBase', 0), state }); if (r && r.ok) LocalAdapter.setMeta('syncBase', r.at); return r; },
    async pull() { const r = await this.call({ action: 'pull' }); if (r && r.ok && r.state) LocalAdapter.setMeta('syncBase', r.at); return r; },
    async inbox() { return this.call({ action: 'inbox' }); },
    async replies(emails, since) { return this.call({ action: 'replies', emails, since }, 40000); }
  };

  let adapter = LocalAdapter;
  window.STORE = {
    use(a) { adapter = a; }, adapter: () => adapter, Hosted,
    tenants: () => adapter.tenants(), current: () => adapter.current(),
    open(t) { adapter.setCurrent(t); const ts = adapter.tenants(); if (!ts.includes(t)) { ts.push(t); adapter.setTenants(ts); } return adapter.load(t); },
    save(s) { s.updated = Date.now(); adapter.save(s.tenant.id, s); },
    load: t => adapter.load(t), meta: (k, d) => adapter.getMeta(k, d), setMeta: (k, v) => adapter.setMeta(k, v),
    fput, fget,
    exportJSON(s) { return JSON.stringify({ app: 'keg-crm-v3', exported: Date.now(), state: s }); },
    parseImport(txt) { const j = JSON.parse(txt); const s = j.state || j; if (!s || s.v !== 3 || !s.tenant) throw new Error('Not a KEG CRM v3 backup file'); return s; }
  };
})();
