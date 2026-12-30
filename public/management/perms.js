/* الصلاحيات، روابط أقسام التشغيل، وشاشة المستخدمين. الحماية الحقيقية في قاعدة البيانات (34-management.sql) — هنا بنخفي بس */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const SECTIONS = [['tasks', 'المهام'], ['contracts', 'العقود'], ['prpo', 'PR / PO'], ['invoices', 'الفواتير'], ['ded', 'خصومات الإنشاء'], ['leak', 'التسريبات'], ['hvac', 'التكييف'], ['util', 'المرافق والعدادات'], ['opm', 'تقرير OPM'], ['paid', 'رابط الخدمات المدفوعة'], ['building', 'رابط صيانة المباني']];
  const MODE = { todo: 'tasks', con: 'contracts', prpo: 'prpo', inv: 'invoices', ded: 'ded', leak: 'leak', hvac: 'hvac', util: 'util' };
  const LINKS = {
    paid: ['الخدمات المدفوعة', '../paid/index.html#', [['/', 'لوحة التحكم'], ['/orders', 'طلبات الخدمة'], ['/leakage', 'تعويضات التسريبات'], ['/units', 'سجل الوحدات'], ['/unit-debts', 'مديونيات الوحدات'], ['/order-log', 'سجل الطلبات'], ['/capacity', 'الطاقة الاستيعابية'], ['/workers', 'العمال'], ['/reports', 'التقارير']]],
    building: ['صيانة المباني والأماكن العامة', '../building/index.html#', [['/', 'لوحة التحكم'], ['/command', 'مركز التشغيل'], ['/buildings', 'المباني'], ['/alarms', 'التنبيهات'], ['/snaglist', 'قائمة العيوب'], ['/inventory', 'حركة المستهلكات'], ['/contractors', 'المقاولين'], ['/leakages', 'تعويضات التسريبات'], ['/payments', 'متابعة الدفع'], ['/dlp-pqa', 'الضمان والجودة'], ['/service-requests', 'طلبات الخدمة'], ['/reports', 'التقارير']]]
  };
  let S = null;
  const can = k => !!S && (S.admin || !!S.access[k]);
  const canEdit = k => !!S && (S.admin || S.access[k] === 'edit');

  function css() {
    let st = $('permCss'); if (!st) { st = document.createElement('style'); st.id = 'permCss'; document.head.appendChild(st); }
    const hide = [];
    for (const [m, k] of Object.entries(MODE)) if (!can(k)) hide.push(`[data-sm="${m}"]`, `[data-tb="${m}"]`, `[data-go="${m}"]`);
    if (!can('opm')) hide.push('[data-sm="opm"]', '[data-opm]', '#hRep');
    if (!can('tasks')) hide.push('[data-ws="General"]');
    // مشاهدة فقط: زرار الإضافة في الشاشة دي بيختفي
    const ro = Object.entries(MODE).filter(([, k]) => !canEdit(k)).map(([m]) => `body.ws[data-m="${m}"] #addBtn,body.ws[data-m="${m}"] #logBtn`);
    st.textContent = (hide.length || ro.length) ? `${hide.concat(ro).join(',')}{display:none!important}` : '';
  }

  // دخول من البوابة: توكن الخدمات المدفوعة محفوظ من صفحة الأقسام
  function withQr(base) {
    let t = null; try { t = sessionStorage.getItem('zw_qp'); } catch (e) {}
    return t && /^[a-f0-9]{64}$/.test(t) && base.startsWith('../paid/') ? base.replace('#', '?qr=' + t + '#') : base;
  }

  function nav() {
    const groups = Object.entries(LINKS).filter(([k]) => can(k));
    const html = groups.map(([, [title, base, items]]) => `<details class="opsg"><summary>${esc(title)}</summary>${items.map(([p, t]) => `<a href="${withQr(base)}${p}">${esc(t)}</a>`).join('')}</details>`).join('')
      + (S.admin ? '<button type="button" class="opsu">المستخدمين والصلاحيات</button>' : '');
    for (const sel of ['#side .snav', '#hSide .hsn']) {
      const host = document.querySelector(sel); if (!host || host.querySelector('.opsbox') || !html) continue;
      const d = document.createElement('div'); d.className = 'opsbox'; d.dir = 'rtl';
      d.innerHTML = (groups.length ? '<p class="opsh">أقسام التشغيل</p>' : '') + html; host.appendChild(d);
    }
  }

  async function users() {
    const sb = window.oraCloud.sb;
    let d = $('permDlg'); if (!d) { d = document.createElement('dialog'); d.id = 'permDlg'; d.dir = 'rtl'; document.body.appendChild(d); }
    const [p, a] = await Promise.all([sb.from('profiles').select('id,full_name,email,role,active').order('full_name'), sb.from('mgmt_access').select('user_id,section,level')]);
    if (p.error || a.error) { window.toast && window.toast('تعذّر تحميل المستخدمين'); return; }
    const of = id => Object.fromEntries(a.data.filter(x => x.user_id === id).map(x => [x.section, x.level]));
    d.innerHTML = `<div class="sh"><h2>المستخدمين والصلاحيات</h2>
      <p class="hint">إضافة حساب جديد من <a href="../building/index.html#/accounts">شاشة الحسابات</a>. المدير (admin) يشوف ويعدّل كل حاجة.</p>
      <select id="permU">${p.data.filter(u => u.role !== 'admin').map(u => `<option value="${u.id}">${esc(u.full_name || u.email)}${u.active ? '' : ' (موقوف)'}</option>`).join('')}</select>
      <div id="permR"></div><div class="acts"><button type="button" id="permX">إغلاق</button></div></div>`;
    const draw = () => {
      const id = $('permU').value; if (!id) { $('permR').innerHTML = '<p class="hint">لسه مفيش مستخدمين غير المديرين.</p>'; return; }
      const cur = of(id);
      $('permR').innerHTML = SECTIONS.map(([k, t]) => `<label class="permrow"><span>${t}</span><select data-k="${k}"><option value="">مخفي</option><option value="view">${k === 'paid' || k === 'building' ? 'ظاهر' : 'مشاهدة'}</option>${k === 'paid' || k === 'building' ? '' : '<option value="edit">تعديل</option>'}</select></label>`).join('');
      $('permR').querySelectorAll('select').forEach(s => {
        s.value = cur[s.dataset.k] || '';
        s.onchange = async () => {
          const q = s.value ? sb.from('mgmt_access').upsert({ user_id: id, section: s.dataset.k, level: s.value }) : sb.from('mgmt_access').delete().eq('user_id', id).eq('section', s.dataset.k);
          const { error } = await q;
          if (error) { window.toast && window.toast('لم يتم الحفظ'); return; }
          const i = a.data.findIndex(x => x.user_id === id && x.section === s.dataset.k); if (i >= 0) a.data.splice(i, 1);
          if (s.value) a.data.push({ user_id: id, section: s.dataset.k, level: s.value });
          window.toast && window.toast('تم الحفظ');
        };
      });
    };
    $('permU').onchange = draw; draw(); $('permX').onclick = () => d.close(); d.showModal();
  }

  // مايتفتحش شاشة ممنوعة حتى لو كانت محفوظة من قبل (render بتنادي الدالة دي)
  window.mgmtGuard = (mode, ws) => {
    if (!S) return [mode, ws];
    if (ws && MODE[mode] && !can(MODE[mode])) mode = 'dash';
    if (ws === 'General' && !can('tasks')) ws = null;
    return [mode, ws];
  };
  window.mgmtAllow = m => !S || (m === 'opm' ? can('opm') : !MODE[m] || can(MODE[m]));
  window.mgmtPerms = s => {
    S = s; css(); nav();
    window.render();
  };
  document.addEventListener('click', e => { if (e.target.closest('.opsu')) users(); });

  const st = document.createElement('style');
  st.textContent = '.opsbox{margin-top:10px;font-family:Cairo,Tahoma,sans-serif}.opsh{margin:8px 12px 4px;font-size:12px;opacity:.6}.opsg summary,.opsg a,.opsbox .opsu{display:block;width:100%;text-align:start;padding:9px 12px;color:#E8ECF5;font:700 13px Cairo,Tahoma,sans-serif;background:none;border:0;cursor:pointer;text-decoration:none;border-radius:10px}.opsg summary{display:list-item}.opsg a{padding-inline-start:26px;font-weight:600;opacity:.85}.opsg a:hover,.opsg summary:hover,.opsbox .opsu:hover{background:#ffffff18}#permDlg{width:min(420px,94vw);border:0;border-radius:18px;padding:0}#permDlg .sh{padding:18px}#permDlg select{padding:8px;border-radius:8px;font:inherit}#permU{width:100%}.permrow{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:6px 0;border-bottom:1px solid #0001}';
  document.head.appendChild(st);
})();
