/* ORA Dashboard – cloud layer.
   Gives the page the same services it had inside claude.ai (database, downloads),
   now backed by the app's own Cloudflare API. Loaded before the app's main script. */
(function () {
  'use strict';
  const POLL_MS = 20000;
  const cache = {};          // col -> Map(id -> {data, ver})
  const subs = {};           // col -> [callback]
  const queue = {};          // "col/id" -> promise chain, so saves of one record go one at a time
  let rev = 0, loaded = null, timer = null, online = true, session = null;

  /* ---------- small notices ---------- */
  function bar(id, text, cls, btn) {
    let el = document.getElementById(id);
    if (!text) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement('div'); el.id = id; el.className = 'oc-bar ' + (cls || ''); document.body.appendChild(el); }
    el.innerHTML = '';
    const s = document.createElement('span'); s.textContent = text; el.appendChild(s);
    if (btn) { const b = document.createElement('button'); b.type = 'button'; b.textContent = btn.label; b.onclick = btn.run; el.appendChild(b); }
  }
  function note(msg) { if (typeof window.toast === 'function') { try { window.toast(msg); return; } catch (_) {} } bar('oc-note', msg, 'warn'); setTimeout(() => bar('oc-note'), 6000); }
  function setOnline(v) {
    if (v === online) return; online = v;
    bar('oc-off', v ? '' : 'Offline – changes cannot be saved until the connection is back.', 'off');
  }

  /* ---------- Supabase (مشروع المباني) بدل Cloudflare. نفس الجلسة بتاعة /building/ ---------- */
  const sb = window.supabase.createClient(
    'https://aoutyafrchecgpafsdnf.supabase.co',
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFvdXR5YWZyY2hlY2dwYWZzZG5mIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTIzNTMzNDEsImV4cCI6MjEwNzkyOTM0MX0.b6DwnZxaJCNf87Xk40_tjCd8xqcRmHMK_ElP9Q58B9Q');
  const toLogin = () => location.replace('./login.html');
  function fail(e) {
    const m = String((e && e.message) || e);
    if (/mgmt_forbidden/.test(m)) return { code: 'server', message: 'ليس لديك صلاحية تعديل في هذه الشاشة' };
    if (/fetch|network/i.test(m)) { setOnline(false); return { code: 'offline', message: 'No connection' }; }
    if (/JWT|not authenticated/i.test(m)) return { code: 'auth', message: 'Session ended' };
    return { code: 'server', message: m };
  }
  async function rows(since) {
    const out = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await sb.from('mgmt_docs').select('col,id,data,ver,del,rev,upd').gt('rev', since).order('rev').range(from, from + 999);
      if (error) throw fail(error);
      setOnline(true); out.push(...data);
      if (data.length < 1000) return out;
    }
  }
  async function save(c, id, data, ver, del) {
    const { data: t, error } = await sb.rpc('mgmt_save', { p_col: c, p_id: id, p_data: data, p_ver: ver, p_del: !!del });
    if (error) throw fail(error);
    setOnline(true);
    if (t.conflict) throw { code: 'conflict', current: t };
    return t;
  }
  async function getSession() {
    const { data: { session: s } } = await sb.auth.getSession();
    if (!s) { toLogin(); throw { code: 'auth' }; }
    const uid = s.user.id;
    const p = await sb.from('profiles').select('full_name,role,active,email').eq('id', uid).single();
    if (p.error) throw fail(p.error);
    const a = await sb.from('mgmt_access').select('section,level').eq('user_id', uid);
    if (a.error) throw fail(a.error);
    return { uid, email: s.user.email, name: p.data.full_name, admin: p.data.role === 'admin' && p.data.active,
      active: p.data.active, access: Object.fromEntries(a.data.map(x => [x.section, x.level])) };
  }

  /* ---------- the database, same calls the page already makes ---------- */
  const col = c => (cache[c] ||= new Map());
  function snap(c) {
    const docs = [...col(c).entries()].map(([id, v]) => ({ id, exists: true, data: () => JSON.parse(JSON.stringify(v.data)) }));
    return { docs, size: docs.length, empty: !docs.length, forEach: f => docs.forEach(f) };
  }
  const fire = c => (subs[c] || []).forEach(f => { try { f(snap(c)); } catch (e) { console.error(e); } });
  function apply(list) {
    const touched = new Set();
    for (const d of list) {
      const m = col(d.col);
      if (d.del) { if (m.has(d.id)) { m.delete(d.id); touched.add(d.col); } (cache._ver ||= new Map()).set(d.col + '/' + d.id, d.ver); }
      else { const o = m.get(d.id); if (!o || o.ver !== d.ver) { m.set(d.id, { data: d.data, ver: d.ver }); touched.add(d.col); } }
    }
    touched.forEach(fire);
  }
  const verOf = (c, id) => { const o = col(c).get(id); if (o) return o.ver; const g = cache._ver && cache._ver.get(c + '/' + id); return g || 0; };

  function load() {
    return loaded ||= rows(0).then(t => { rev = t.reduce((m, d) => Math.max(m, d.rev), 0); apply(t); Object.keys(subs).forEach(fire); start(); return true; })
      .catch(e => { loaded = null; throw e; });
  }
  async function pull() {
    try { const t = await rows(Math.max(0, rev - 20)); if (t.length) { apply(t); rev = t.reduce((m, d) => Math.max(m, d.rev), rev); } }
    catch (_) {}
  }
  function start() {
    clearInterval(timer); timer = setInterval(() => { if (!document.hidden) pull(); }, POLL_MS);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) pull(); });
    window.addEventListener('focus', pull); window.addEventListener('online', pull);
  }
  function serial(key, fn) { const p = (queue[key] || Promise.resolve()).catch(() => {}).then(fn); queue[key] = p; return p; }
  function conflict(c, id, cur) {
    if (cur) { if (cur.del || !cur.data) { col(c).delete(id); (cache._ver ||= new Map()).set(c + '/' + id, cur.ver); } else col(c).set(id, { data: cur.data, ver: cur.ver }); fire(c); }
    note('This record was changed on another device. The latest version is now shown – please make your change again.');
  }
  function doc(path) {
    const [c, id] = String(path).split('/');
    return {
      id,
      async set(data) {
        if (!online && !navigator.onLine) { note('Offline – not saved. Try again when the connection is back.'); throw { code: 'offline' }; }
        return serial(path, async () => {
          const clean = JSON.parse(JSON.stringify(data));
          const was = col(c).get(id), prev = was ? JSON.parse(JSON.stringify(was.data)) : null, v0 = verOf(c, id);
          try {
            const t = await save(c, id, clean, verOf(c, id), false);
            col(c).set(id, { data: clean, ver: t.ver }); fire(c); pull();
            if (!undoing) undo.push(c, id, prev, t.ver, prev ? 'save' : 'add', v0); else undo.last = t.ver;
          } catch (e) {
            if (e.code === 'conflict') conflict(c, id, e.current);
            else if (e.code === 'offline') note('Offline – not saved. Try again when the connection is back.');
            else if (e.code !== 'auth') note('Not saved: ' + (e.message || 'server error'));
            throw e;
          }
        });
      },
      async delete() {
        return serial(path, async () => {
          const v = verOf(c, id); if (!col(c).has(id)) return;
          const prev = JSON.parse(JSON.stringify(col(c).get(id).data)), v0 = v;
          try {
            const t = await save(c, id, prev, v, true);
            col(c).delete(id); (cache._ver ||= new Map()).set(c + '/' + id, t.ver); fire(c); pull();
            if (!undoing) undo.push(c, id, prev, t.ver, 'delete', v0); else undo.last = t.ver;
          } catch (e) {
            if (e.code === 'conflict') conflict(c, id, e.current);
            else if (e.code !== 'auth') note('Not deleted: ' + (e.message || 'no connection'));
            throw e;
          }
        });
      },
      onSnapshot(cb, err) {
        const f = () => { const o = col(c).get(id); cb({ id, exists: !!o, data: () => (o ? JSON.parse(JSON.stringify(o.data)) : undefined) }); };
        (subs[c] ||= []).push(f);
        load().then(f).catch(e => { if (err) err(e); });
        return () => { subs[c] = (subs[c] || []).filter(x => x !== f); };
      },
      async get() { await load(); const o = col(c).get(id); return { id, exists: !!o, data: () => (o ? JSON.parse(JSON.stringify(o.data)) : undefined) }; }
    };
  }
  /* ---------- Undo: the last changes made on this screen, newest first ----------
     Undo puts the record back exactly as it was before the change, through the same save / delete
     as the page (soft delete only, nothing is erased). It refuses if the record was changed again
     since (another device, or a later save), so it never overwrites newer work. Kept until the page is reloaded. */
  let undoing = false;
  const NAMES = { tasks: 'Tasks', invoices: 'Invoices', settings: 'Settings', prpo: 'PR/PO Cycle', deductions: 'Construction Deductions', leak: 'Leakages', leakcs: 'Leakage case', contracts: 'Contracts', inv: 'Invoices', hvac: 'HVAC', util: 'Utilities', meters: 'Meters', units: 'Units', opm: 'OPM report' };
  const undo = {
    list: [],
    push(c, id, prev, ver, kind, v0) { this.list.push({ c, id, prev, ver, kind, v0, at: Date.now() }); if (this.list.length > 30) this.list.shift(); this.draw(); },
    label(x) { const n = NAMES[x.c] || (x.c.charAt(0).toUpperCase() + x.c.slice(1)); return (x.kind === 'add' ? 'new record in ' : x.kind === 'delete' ? 'delete in ' : 'change in ') + n; },
    draw() {
      let b = document.getElementById('ocUndo');
      if (!b) {
        b = document.createElement('button'); b.type = 'button'; b.id = 'ocUndo'; b.setAttribute('aria-label', 'Undo last change');
        b.onclick = () => this.run(); document.body.appendChild(b);
        const st = document.createElement('style');
        st.textContent = '#ocUndo{position:fixed;right:max(14px,env(safe-area-inset-right));bottom:84px;z-index:60;display:flex;align-items:center;gap:6px;height:40px;padding:0 14px;border-radius:20px;border:1px solid #c9b48a;background:#14213D;color:#fff;font:700 14px Cairo,Tahoma,sans-serif;box-shadow:0 4px 14px rgba(20,33,61,.25);cursor:pointer;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent}#ocUndo[disabled]{background:#8E96A8;border-color:#8E96A8;box-shadow:none;cursor:default}#ocUndo b{color:#E3B54A;font-size:18px;line-height:1}#ocUndo small{font-weight:600;opacity:.8;max-width:42vw;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}@media print{#ocUndo{display:none}}';
        document.head.appendChild(st);
        // sit just above whatever bar is fixed at the bottom of this screen (bottom menu, Export / + PO bar), never on top of it
        const fixedUp = e => { for (; e && e !== document.body; e = e.parentElement) { const p = getComputedStyle(e).position; if (p === 'fixed' || p === 'sticky') return true; } return false; };
        const place = () => {
          if (b.hidden) return; const x = innerWidth - 40; let y = innerHeight - 3;
          while (y > innerHeight * 0.55) { const e = document.elementsFromPoint(x, y).find(n => n !== b && !b.contains(n)); if (!e || !fixedUp(e)) break; y -= 6; }
          b.style.bottom = Math.round(innerHeight - y + 10) + 'px';
        };
        this.place = place; setInterval(() => { if (!document.hidden) place(); }, 1200); addEventListener('resize', place); addEventListener('scroll', place, { passive: true });
      }
      const x = this.list[this.list.length - 1];
      b.disabled = !x || this.busy;
      b.innerHTML = '<b>↶</b><span>Undo</span>' + (x ? '<small>' + this.label(x) + '</small>' : '');
      b.title = x ? 'Undo the last ' + this.label(x) : 'Nothing to undo yet';
      if (this.place) setTimeout(this.place, 0);
    },
    async run() {
      const x = this.list[this.list.length - 1]; if (!x || this.busy) return;
      if (verOf(x.c, x.id) !== x.ver) { this.list.pop(); this.draw(); note('Cannot undo: this record was changed again after that (on this or another device). Nothing was changed.'); return; }
      this.busy = true; undoing = true; this.last = 0; this.draw();
      try {
        if (x.kind === 'add') await doc(x.c + '/' + x.id).delete();
        else await doc(x.c + '/' + x.id).set(x.prev);   // also brings a deleted record back
        this.list.pop(); note('Undone: ' + this.label(x));
        // the record is now exactly as it was after the earlier change on it, so that earlier change can be undone next
        for (let i = this.list.length - 1; i >= 0; i--) { const y = this.list[i]; if (y.c === x.c && y.id === x.id) { if (y.ver === x.v0 && this.last) y.ver = this.last; break; } }
      } catch (e) { if (e && e.code === 'conflict') this.list.pop(); }
      finally { undoing = false; this.busy = false; this.draw(); }
    }
  };
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
      const t = e.target; if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (document.querySelector('dialog[open]')) return;
      e.preventDefault(); undo.run();
    }
  });
  window.oraUndo = undo;

  const db = {
    collection(c) {
      return {
        onSnapshot(cb, err) {
          (subs[c] ||= []).push(cb);
          load().then(() => cb(snap(c))).catch(e => { if (err) err(e); });
          return () => { subs[c] = (subs[c] || []).filter(f => f !== cb); };
        },
        doc: id => doc(c + '/' + id)
      };
    },
    doc
  };

  /* ---------- downloads ---------- */
  const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const downloads = {
    async save({ filename, data }) {
      const blob = data instanceof Blob ? data : new Blob([data]);
      const name = String(filename || 'download').replace(/[\\/:*?"<>|]/g, '-');
      if (isIOS && navigator.canShare) {
        const f = new File([blob], name, { type: blob.type || 'application/octet-stream' });
        if (navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f], title: name }); return { ok: true }; } catch (e) { if (e && e.name === 'AbortError') return { ok: false }; } }
      }
      const u = URL.createObjectURL(blob), a = document.createElement('a');
      a.href = u; a.download = name; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(u), 60000);
      return { ok: true };
    }
  };

  /* ---------- what the page asks for ---------- */
  window.claude = {
    async use(name) {
      if (name === 'db') {
        try { session = session || await getSession(); if (window.mgmtPerms) window.mgmtPerms(session); await load(); undo.draw(); return db; }
        catch (e) {
          if (e.code === 'offline') { bar('oc-off', 'Offline – your data will load as soon as the connection is back.', 'off'); window.addEventListener('online', () => location.reload(), { once: true }); }
          throw e;
        }
      }
      if (name === 'downloads') return downloads;
      return null;   // desktop installer and AI helpers are not part of the standalone app
    }
  };
  window.oraCloud = { sb, pull, toLogin, getSession, rows, get session() { return session; }, reloadAll: () => { loaded = null; Object.keys(cache).forEach(k => k !== '_ver' && cache[k].clear()); return load(); } };
  window.addEventListener('offline', () => setOnline(false));
})();
