/* Data & backup (نسخة واستيراد من Supabase) وحفظ قالب OPM على الجهاز */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const say = m => (typeof window.toast === 'function' ? window.toast(m) : alert(m));
  document.addEventListener('click', e => { const c = e.target.closest('[data-close]'); if (c) c.closest('dialog').close(); });
  const COLN = { tasks: 'Tasks', contracts: 'Contracts', invoices: 'Invoices', prpo: 'PR/PO', deductions: 'Deductions', leak: 'Leakages', leakcs: 'Leakage cases', hvac: 'HVAC', util: 'Utilities', meters: 'Meters', opm: 'OPM report', settings: 'Settings', units: 'Units' };
  const label = d => { const x = d.data || {}; return x.t || x.n || x.title || x.u || x.name || d.id; };

  async function openData() {
    const s = window.oraCloud.session || await window.oraCloud.getSession();
    const d = $('dataDlg'); if (typeof window.show === 'function') window.show(d); else d.showModal();
    $('dbMe').textContent = s.email; $('dbMsg').textContent = '';
    $('dbAdmin').hidden = !s.admin;
  }
  window.oraOpenData = openData;
  (() => { const t = document.querySelector('.htop'); if (!t || $('hData')) return; const b = document.createElement('button'); b.type = 'button'; b.id = 'hData'; b.textContent = 'Data & backup'; b.className = 'hdate'; b.style.cssText = 'cursor:pointer;background:transparent;margin-inline-start:auto;margin-inline-end:8px'; b.onclick = openData; t.insertBefore(b, $('hDate') || null); })();

  async function backup() {
    const all = await window.oraCloud.rows(0);
    const records = all.map(r => ({ col: r.col, id: r.id, data: r.data, ver: r.ver, del: r.del ? 1 : 0 }));
    const snap = { app: 'ORA Dashboard', format: 1, created: new Date().toISOString(), total: records.filter(r => !r.del).length, records };
    const dl = await window.claude.use('downloads');
    await dl.save({ filename: `Projects Dashboard backup ${snap.created.slice(0, 10)}.json`, data: new Blob([JSON.stringify(snap)], { type: 'application/json' }) });
  }
  let plan = null;
  async function readBackup(file) {
    plan = null; $('dbPlan').innerHTML = '';
    let b; try { b = JSON.parse(await file.text()); } catch (_) { $('dbMsg').textContent = 'This file is not a backup (not JSON).'; return; }
    if (b.app !== 'ORA Dashboard' || !Array.isArray(b.records)) { $('dbMsg').textContent = 'This file is not a Projects Dashboard backup.'; return; }
    plan = b.records; $('dbMsg').textContent = '';
    const counts = {}; for (const r of plan) if (!+r.del) counts[r.col] = (counts[r.col] || 0) + 1;
    $('dbPlan').innerHTML = `<div class="dbsum"><b>${esc(file.name)}</b> · ${plan.length} records<br><small>${Object.entries(counts).map(([k, v]) => esc((COLN[k] || k) + ' ' + v)).join(' · ')}</small>
      <p class="hint">Records with the same id are replaced by the file. Nothing is deleted.</p><button type="button" id="dbGo" class="pri">Import this file</button></div>`;
  }
  async function runImport() {
    $('dbGo').disabled = true;
    const { data, error } = await window.oraCloud.sb.rpc('mgmt_import', { p_records: plan.map(r => ({ col: r.col, id: r.id, data: r.data, del: +r.del || 0 })) });
    if (error) { $('dbMsg').textContent = 'Import failed, nothing was changed: ' + error.message; $('dbGo').disabled = false; return; }
    await window.oraCloud.pull(); $('dbPlan').innerHTML = ''; $('dbMsg').textContent = `Imported: ${data} records added or changed.`;
  }
  document.addEventListener('click', async e => {
    const t = e.target;
    if (t.id === 'dbOut') { await window.oraCloud.sb.auth.signOut(); window.oraCloud.toLogin(); return; }
    if (t.closest('[data-sm=data]')) { e.stopPropagation(); document.body.classList.remove('sopen'); openData(); return; }
    if (t.id === 'dbNow') { t.disabled = true; try { await backup(); } catch (x) { say(x.message || 'Could not make the backup'); } t.disabled = false; return; }
    if (t.id === 'dbGo') runImport();
  });
  document.addEventListener('change', e => { if (e.target.id === 'dbFile' && e.target.files[0]) { readBackup(e.target.files[0]); e.target.value = ''; } });

  /* ---------- OPM template: kept on this device; IndexedDB copy so large files are kept too ---------- */
  const IDB = () => new Promise((ok, no) => { const r = indexedDB.open('ora-device', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const idbSet = async (k, v) => { const d = await IDB(); await new Promise((ok, no) => { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = ok; t.onerror = () => no(t.error); }); };
  const idbGet = async k => { const d = await IDB(); return new Promise((ok, no) => { const t = d.transaction('kv').objectStore('kv').get(k); t.onsuccess = () => ok(t.result); t.onerror = () => no(t.error); }); };
  // capture phase: runs before the page's own handler clears the file input
  document.addEventListener('change', e => { if (e.target.id !== 'opTpl') return; const f = e.target.files[0]; if (!f) return; f.arrayBuffer().then(buf => idbSet('opmTpl', { name: f.name, buf })).catch(() => {}); }, true);
  (async () => {
    try {
      let has = false; try { has = !!localStorage.getItem('opmTpl'); } catch (_) {}
      const v = await idbGet('opmTpl');
      if (v && v.buf) {
        if (!has && window.__oraTpl) window.__oraTpl.set(v.buf);
        const n = $('opTplN'); if (n) n.textContent = 'Template on this device: ' + v.name;
      }
    } catch (_) {}
  })();
})();
