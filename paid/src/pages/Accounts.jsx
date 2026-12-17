import React, { useEffect, useState } from 'react'
import { supabase, logAction } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import { toLoginEmail, toUsername, LOGIN_DOMAIN } from '../lib/username'
import UserQrModal from '../components/UserQrModal'
import { ROLES, ROLE_LABEL, isProviderRole } from '../lib/roles'


export default function Accounts() {
  const { profile } = useAuth()
  const isAdmin = profile?.role === 'admin'
  const [accounts, setAccounts] = useState([])
  const [contractors, setContractors] = useState([])
  const [loading, setLoading] = useState(true)
  const [editingId, setEditingId] = useState(null)
  const [editForm, setEditForm] = useState({ full_name: '', phone: '', role: '', contractor_id: '', active: true })
  const [saving, setSaving] = useState(false)
  const [showCreate, setShowCreate] = useState(false)
  const [createForm, setCreateForm] = useState({ email: '', password: '', full_name: '', phone: '', role: 'viewer', contractor_id: '' })
  const [creating, setCreating] = useState(false)
  const [search, setSearch] = useState('')
  const [advAcc, setAdvAcc] = useState(null)
  const [advForm, setAdvForm] = useState({ full_name: '', phone: '', email: '', role: 'viewer', contractor_id: '', active: true, password: '' })
  const [advSaving, setAdvSaving] = useState(false)
  const [delAcc, setDelAcc] = useState(null)
  const [delText, setDelText] = useState('')
  const [delSaving, setDelSaving] = useState(false)
  const [qrAcc, setQrAcc] = useState(null)

  async function load() {
    setLoading(true)
    const [{ data: profiles }, { data: contrs }] = await Promise.all([
      supabase.from('profiles').select('*, contractors(name)').order('created_at', { ascending: false }),
      supabase.from('contractors').select('id, name').order('name'),
    ])
    setAccounts(profiles || [])
    setContractors(contrs || [])
    setLoading(false)
  }

  useEffect(() => { load() }, [])

  function startEdit(acc) {
    setEditingId(acc.id)
    setEditForm({
      full_name: acc.full_name || '',
      phone: acc.phone || '',
      role: acc.role || 'viewer',
      contractor_id: acc.contractor_id || '',
      active: acc.active !== false,
      zone_access: !!acc.zone_access,
    })
  }

  async function saveEdit(id) {
    if (isProviderRole(editForm.role) && !editForm.contractor_id) { alert('لازم تحدد المستخدم ده تبع أنهي مقاول'); return }
    setSaving(true)
    const update = {
      full_name: editForm.full_name,
      phone: editForm.phone || null,
      role: editForm.role,
      contractor_id: isProviderRole(editForm.role) ? editForm.contractor_id : null,
      active: editForm.active,
    }
    // يتبعت فقط لو اتغير (علشان الحفظ يشتغل حتى قبل تنفيذ SQL 32)
    if (!!editForm.zone_access !== !!accounts.find(a => a.id === id)?.zone_access) update.zone_access = !!editForm.zone_access
    // منع تعطيل أو تحويل آخر أدمن نشط (حماية إضافية قبل قاعدة البيانات)
    const target = accounts.find(a => a.id === id)
    const activeAdmins = accounts.filter(a => a.role === 'admin' && a.active !== false)
    const isLastActiveAdmin = target?.role === 'admin' && target.active !== false && activeAdmins.filter(a => a.id !== id).length === 0
    if (isLastActiveAdmin && (editForm.role !== 'admin' || !editForm.active)) {
      alert('لا يمكن تعطيل أو تحويل آخر مدير نشط في النظام')
      setSaving(false)
      return
    }
    const { error } = await supabase.from('profiles').update(update).eq('id', id)
    if (!error) {
      logAction(profile.id, 'profile_updated', { target_id: id, ...update })
      setEditingId(null)
      load()
    } else {
      alert('خطأ: ' + error.message)
    }
    setSaving(false)
  }

  async function createAccount(e) {
    e.preventDefault()
    setCreating(true)
    // إنشاء الحساب داخل قاعدة البيانات عبر دالة آمنة للمدير فقط (admin_create_user)
    // اسم المستخدم يتحول تلقائياً إلى username@orasys.com
    const { data, error } = await supabase.rpc('admin_create_user', {
      p_email: toLoginEmail(createForm.email),
      p_password: createForm.password,
      p_full_name: createForm.full_name,
      p_phone: createForm.phone || null,
      p_role: createForm.role,
      p_contractor_id: createForm.contractor_id || null,
    })
    if (error) {
      alert('خطأ في إنشاء الحساب: ' + (error.message || 'حدث خطأ'))
      setCreating(false)
      return
    }
    if (!data) {
      alert('تعذر إنشاء الحساب')
      setCreating(false)
      return
    }
    logAction(profile.id, 'account_created', { email: toLoginEmail(createForm.email), role: createForm.role })
    setShowCreate(false)
    setCreateForm({ email: '', password: '', full_name: '', phone: '', role: 'viewer', contractor_id: '' })
    setCreating(false)
    load()
  }

  function openAdvanced(acc) {
    setAdvAcc(acc)
    setAdvForm({
      full_name: acc.full_name || '',
      phone: acc.phone || '',
      email: toUsername(acc.email || ''),
      role: acc.role || 'viewer',
      contractor_id: acc.contractor_id || '',
      active: acc.active !== false,
      password: '',
    })
  }

  // الحذف والتعديل المتقدم يتمّان داخل قاعدة البيانات عبر دوال آمنة (supabase/setup.sql)
  async function invokeManage(body) {
    if (body.action === 'delete') {
      const { error } = await supabase.rpc('admin_delete_user', { p_user_id: body.user_id })
      return error ? (error.message || 'حدث خطأ أثناء الحذف') : null
    }
    const { error } = await supabase.rpc('admin_update_user', {
      p_user_id: body.user_id,
      p_full_name: body.full_name,
      p_phone: body.phone,
      p_email: body.email,
      p_role: body.role,
      p_contractor_id: body.contractor_id,
      p_active: body.active,
      p_password: body.password,
    })
    return error ? (error.message || 'حدث خطأ أثناء الحفظ') : null
  }

  async function saveAdvanced() {
    if (!advAcc) return
    setAdvSaving(true)
    const errMsg = await invokeManage({
      action: 'update',
      user_id: advAcc.id,
      full_name: advForm.full_name,
      phone: advForm.phone || null,
      email: advForm.email ? toLoginEmail(advForm.email) : null,
      role: advForm.role,
      contractor_id: advForm.contractor_id || null,
      active: advForm.active,
      password: advForm.password || null,
    })
    if (errMsg) {
      alert('خطأ: ' + errMsg)
      setAdvSaving(false)
      return
    }
    logAction(profile.id, 'profile_updated', { target_id: advAcc.id, advanced: true })
    setAdvAcc(null)
    setAdvSaving(false)
    load()
  }

  async function confirmDelete() {
    if (!delAcc || delText !== 'حذف') return
    setDelSaving(true)
    const errMsg = await invokeManage({ action: 'delete', user_id: delAcc.id })
    if (errMsg) {
      alert('خطأ: ' + errMsg)
      setDelSaving(false)
      return
    }
    logAction(profile.id, 'account_deleted', { target_id: delAcc.id, name: delAcc.full_name, email: delAcc.email })
    setDelAcc(null)
    setDelText('')
    setDelSaving(false)
    load()
  }

  const filtered = search
    ? accounts.filter(a => (a.full_name || '').includes(search) || (a.email || '').includes(search) || (a.phone || '').includes(search) || (ROLE_LABEL[a.role] || '').toLowerCase().includes(search.toLowerCase()))
    : accounts

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>إدارة الحسابات</h1>
          <p>{accounts.length} حساب مسجل</p>
        </div>
        {isAdmin && <button className="btn btn-amber" onClick={() => setShowCreate(true)}>+ حساب جديد</button>}
      </div>

      <div className="card card-pad" style={{ marginBottom: 16 }}>
        <div className="field" style={{ marginBottom: 0 }}>
          <label>بحث بالاسم أو التليفون أو الدور</label>
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="بحث..." />
        </div>
      </div>

      <div className="card">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>الاسم</th>
                <th>اسم المستخدم</th>
                <th>رقم الهاتف</th>
                <th>الدور</th>
                <th>المقاول المرتبط</th>
                <th>الحالة</th>
                {isAdmin && <th>إجراءات</th>}
              </tr>
            </thead>
            <tbody>
              {loading && <tr><td colSpan={isAdmin ? 7 : 6} className="muted" style={{ padding: 20 }}>جارِ التحميل...</td></tr>}
              {!loading && filtered.length === 0 && <tr><td colSpan={isAdmin ? 7 : 6}><div className="empty-state">لا توجد حسابات</div></td></tr>}
              {filtered.map(acc => (
                <tr key={acc.id}>
                  {editingId === acc.id ? (
                    <>
                      <td>
                        <input value={editForm.full_name} onChange={e => setEditForm({ ...editForm, full_name: e.target.value })} style={{ width: 130 }} />
                      </td>
                      <td className="muted" style={{ fontSize: 12.5 }}>{acc.email ? toUsername(acc.email) : '—'}</td>
                      <td>
                        <input value={editForm.phone} onChange={e => setEditForm({ ...editForm, phone: e.target.value })} placeholder="01XXXXXXXXX" style={{ width: 140 }} />
                      </td>
                      <td>
                        <select value={editForm.role} onChange={e => setEditForm({ ...editForm, role: e.target.value })} style={{ width: 100 }}>
                          {ROLES.map(r => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                        </select>
                      </td>
                      <td>
                        {isProviderRole(editForm.role) ? (
                          <select value={editForm.contractor_id} onChange={e => setEditForm({ ...editForm, contractor_id: e.target.value })} style={{ width: 130 }}>
                            <option value="">اختر مقاولاً...</option>
                            {contractors.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                          </select>
                        ) : <span className="muted">—</span>}
                      </td>
                      <td>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, cursor: 'pointer' }}>
                          <input type="checkbox" checked={editForm.active} onChange={e => setEditForm({ ...editForm, active: e.target.checked })} />
                          {editForm.active ? 'نشط' : 'معطل'}
                        </label>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, cursor: 'pointer' }}>
                          <input type="checkbox" checked={!!editForm.zone_access} onChange={e => setEditForm({ ...editForm, zone_access: e.target.checked })} />
                          شاشة Zone Owner
                        </label>
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 4 }}>
                          <button className="btn btn-primary btn-sm" onClick={() => saveEdit(acc.id)} disabled={saving}>{saving ? '...' : 'حفظ'}</button>
                          <button className="btn btn-ghost btn-sm" onClick={() => setEditingId(null)}>إلغاء</button>
                        </div>
                      </td>
                    </>
                  ) : (
                    <>
                      <td style={{ fontWeight: 600 }}>{acc.full_name}</td>
                      <td className="muted" style={{ fontSize: 12.5 }}>{acc.email ? toUsername(acc.email) : '—'}</td>
                      <td>{acc.phone || <span className="muted">—</span>}</td>
                      <td>
                        <span className="badge" style={acc.role === 'admin' ? { background: 'var(--info-soft)', color: 'var(--info)' } : { background: 'var(--surface-sunken)', color: 'var(--ink-soft)' }}>
                          {ROLE_LABEL[acc.role] || acc.role}
                        </span>
                        {acc.zone_access && <span className="badge" style={{ marginInlineStart: 4 }}>Zone</span>}
                      </td>
                      <td>{acc.contractors?.name || <span className="muted">—</span>}</td>
                      <td>
                        <span style={{ color: acc.active !== false ? 'var(--good)' : 'var(--bad)', fontWeight: 600, fontSize: 12.5 }}>
                          {acc.active !== false ? 'نشط' : 'معطل'}
                        </span>
                      </td>
                      {isAdmin && (
                        <td>
                          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                            <button className="btn btn-ghost btn-sm" onClick={() => startEdit(acc)}>✏️ تعديل</button>
                            <button className="btn btn-ghost btn-sm" onClick={() => openAdvanced(acc)}>⚙️ متقدم</button>
                            <button className="btn btn-ghost btn-sm" onClick={() => setQrAcc(acc)}>📱 كود QR</button>
                            <button className="btn btn-danger btn-sm" onClick={() => { setDelAcc(acc); setDelText('') }}>🗑 حذف</button>
                          </div>
                        </td>
                      )}
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {qrAcc && <UserQrModal account={qrAcc} onClose={() => setQrAcc(null)} />}

      {/* إنشاء حساب جديد */}
      {showCreate && (
        <div className="modal-backdrop" onClick={() => setShowCreate(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header"><h3>حساب جديد</h3><button className="modal-close" onClick={() => setShowCreate(false)}>×</button></div>
            <form onSubmit={createAccount}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="field"><label>الاسم الكامل</label><input value={createForm.full_name} onChange={e => setCreateForm({ ...createForm, full_name: e.target.value })} required /></div>
                  <div className="field"><label>اسم المستخدم (يُضاف له @{LOGIN_DOMAIN} تلقائياً)</label><input type="text" dir="ltr" autoCapitalize="none" value={createForm.email} onChange={e => setCreateForm({ ...createForm, email: e.target.value })} required /></div>
                </div>
                <div className="form-grid">
                  <div className="field"><label>كلمة المرور</label><input type="password" value={createForm.password} onChange={e => setCreateForm({ ...createForm, password: e.target.value })} required minLength={6} /></div>
                  <div className="field"><label>رقم الهاتف</label><input value={createForm.phone} onChange={e => setCreateForm({ ...createForm, phone: e.target.value })} placeholder="01XXXXXXXXX" /></div>
                </div>
                <div className="form-grid">
                  <div className="field">
                    <label>الدور</label>
                    <select value={createForm.role} onChange={e => setCreateForm({ ...createForm, role: e.target.value })}>
                      {ROLES.map(r => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                    </select>
                  </div>
                  {isProviderRole(createForm.role) && (
                    <div className="field">
                      <label>تبع أنهي مقاول؟</label>
                      <select required value={createForm.contractor_id} onChange={e => setCreateForm({ ...createForm, contractor_id: e.target.value })}>
                        <option value="">اختر مقاولاً...</option>
                        {contractors.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                    </div>
                  )}
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-ghost" onClick={() => setShowCreate(false)}>إلغاء</button>
                <button type="submit" className="btn btn-primary" disabled={creating}>{creating ? 'جارِ الإنشاء...' : 'إنشاء الحساب'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* التعديل المتقدم */}
      {advAcc && (
        <div className="modal-backdrop" onClick={() => setAdvAcc(null)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header"><h3>⚙️ تعديل متقدم — {advAcc.full_name}</h3><button className="modal-close" onClick={() => setAdvAcc(null)}>×</button></div>
            <div className="modal-body">
              <div className="form-grid">
                <div className="field"><label>الاسم الكامل</label><input value={advForm.full_name} onChange={e => setAdvForm({ ...advForm, full_name: e.target.value })} /></div>
                <div className="field"><label>اسم المستخدم</label><input type="text" dir="ltr" autoCapitalize="none" value={advForm.email} onChange={e => setAdvForm({ ...advForm, email: e.target.value })} /></div>
              </div>
              <div className="form-grid">
                <div className="field"><label>رقم الهاتف</label><input value={advForm.phone} onChange={e => setAdvForm({ ...advForm, phone: e.target.value })} placeholder="01XXXXXXXXX" /></div>
                <div className="field"><label>كلمة مرور جديدة (اختياري)</label><input type="password" value={advForm.password} onChange={e => setAdvForm({ ...advForm, password: e.target.value })} minLength={6} placeholder="اتركه فارغاً لعدم التغيير" /></div>
              </div>
              <div className="form-grid">
                <div className="field">
                  <label>الدور</label>
                  <select value={advForm.role} onChange={e => setAdvForm({ ...advForm, role: e.target.value })}>
                    {ROLES.map(r => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                  </select>
                </div>
                {isProviderRole(advForm.role) && (
                  <div className="field">
                    <label>تبع أنهي مقاول؟</label>
                    <select value={advForm.contractor_id} onChange={e => setAdvForm({ ...advForm, contractor_id: e.target.value })}>
                      <option value="">اختر مقاولاً...</option>
                      {contractors.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </div>
                )}
              </div>
              <div className="field" style={{ marginBottom: 0 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                  <input type="checkbox" checked={advForm.active} onChange={e => setAdvForm({ ...advForm, active: e.target.checked })} />
                  الحساب نشط
                </label>
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-ghost" onClick={() => setAdvAcc(null)}>إلغاء</button>
              <button className="btn btn-primary" disabled={advSaving} onClick={saveAdvanced}>{advSaving ? 'جارِ الحفظ...' : '💾 حفظ التعديلات'}</button>
            </div>
          </div>
        </div>
      )}

      {/* تأكيد حذف الحساب */}
      {delAcc && (
        <div className="modal-backdrop" onClick={() => setDelAcc(null)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header"><h3 style={{ color: 'var(--bad)' }}>🗑 حذف الحساب</h3><button className="modal-close" onClick={() => setDelAcc(null)}>×</button></div>
            <div className="modal-body">
              <div className="alert alert-bad" style={{ marginBottom: 12 }}>
                هل أنت متأكد من حذف حساب <b>{delAcc.full_name}</b>{delAcc.email ? ` (${toUsername(delAcc.email)})` : ''}؟
                <br />لن يستطيع صاحب الحساب تسجيل الدخول مرة أخرى، وسيتم الاحتفاظ بسجل عملياته التاريخي.
              </div>
              <div className="field">
                <label>اكتب <b>حذف</b> للتأكيد</label>
                <input value={delText} onChange={e => setDelText(e.target.value)} placeholder="حذف" style={{ maxWidth: 200 }} />
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-ghost" onClick={() => setDelAcc(null)}>إلغاء</button>
              <button className="btn btn-danger" disabled={delText !== 'حذف' || delSaving} onClick={confirmDelete}>{delSaving ? 'جارِ الحذف...' : '🗑 حذف الحساب نهائياً'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
