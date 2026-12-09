import React, { useEffect, useState } from 'react'
import { supabase, logAction } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'

export default function Contractors() {
  const { profile } = useAuth()
  const isAdmin = profile?.role === 'admin'
  const [contractors, setContractors] = useState([])
  const [specialties, setSpecialties] = useState([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState({ name: '', code: '', phone: '', specialty_ids: [] })
  const [saving, setSaving] = useState(false)

  // تعديل مقاول
  const [editC, setEditC] = useState(null)
  const [editForm, setEditForm] = useState({ name: '', code: '', phone: '', status: 'active', specialty_ids: [] })
  const [editSaving, setEditSaving] = useState(false)

  // حذف مقاول
  const [delC, setDelC] = useState(null)
  const [delText, setDelText] = useState('')
  const [delSaving, setDelSaving] = useState(false)
  const [delInfo, setDelInfo] = useState({ orders: 0, accounts: 0, workers: 0, loading: false })

  async function load() {
    setLoading(true)
    const [{ data: c }, { data: s }] = await Promise.all([
      supabase.from('contractors').select('*, contractor_specialties(specialty_id, specialties(name)), workers(id, work_status, active)').order('created_at', { ascending: false }),
      supabase.from('specialties').select('id, name').eq('active', true).order('name'),
    ])
    setContractors(c || [])
    setSpecialties(s || [])
    setLoading(false)
  }

  useEffect(() => { load() }, [])

  async function submit(e) {
    e.preventDefault()
    setSaving(true)
    const { data, error } = await supabase.from('contractors').insert({ name: form.name, code: form.code || null, phone: form.phone || null }).select().single()
    if (!error) {
      if (form.specialty_ids.length) {
        await supabase.from('contractor_specialties').insert(form.specialty_ids.map(sid => ({ contractor_id: data.id, specialty_id: sid })))
      }
      logAction(profile.id, 'contractor_created', { name: form.name })
      setShowForm(false)
      setForm({ name: '', code: '', phone: '', specialty_ids: [] })
      load()
    } else {
      alert('خطأ: ' + error.message)
    }
    setSaving(false)
  }

  function toggleSpecialty(id) {
    setForm(f => ({ ...f, specialty_ids: f.specialty_ids.includes(id) ? f.specialty_ids.filter(x => x !== id) : [...f.specialty_ids, id] }))
  }

  function openEdit(c) {
    setEditC(c)
    setEditForm({
      name: c.name || '',
      code: c.code || '',
      phone: c.phone || '',
      status: c.status || 'active',
      specialty_ids: (c.contractor_specialties || []).map(cs => cs.specialty_id),
    })
  }

  function toggleEditSpecialty(id) {
    setEditForm(f => ({ ...f, specialty_ids: f.specialty_ids.includes(id) ? f.specialty_ids.filter(x => x !== id) : [...f.specialty_ids, id] }))
  }

  async function saveEdit() {
    if (!editC) return
    if (!editForm.name.trim()) { alert('اسم المقاول مطلوب'); return }
    setEditSaving(true)
    const { error } = await supabase.from('contractors').update({
      name: editForm.name.trim(),
      code: editForm.code.trim() || null,
      phone: editForm.phone.trim() || null,
      status: editForm.status,
    }).eq('id', editC.id)
    if (error) {
      alert('خطأ: ' + error.message)
      setEditSaving(false)
      return
    }
    await supabase.from('contractor_specialties').delete().eq('contractor_id', editC.id)
    if (editForm.specialty_ids.length) {
      const { error: se } = await supabase.from('contractor_specialties')
        .insert(editForm.specialty_ids.map(sid => ({ contractor_id: editC.id, specialty_id: sid })))
      if (se) alert('تم حفظ البيانات لكن تعذّر حفظ التخصصات: ' + se.message)
    }
    logAction(profile.id, 'contractor_updated', { contractor_id: editC.id, name: editForm.name })
    setEditC(null)
    setEditSaving(false)
    load()
  }

  async function openDelete(c) {
    setDelC(c)
    setDelText('')
    setDelInfo({ orders: 0, accounts: 0, workers: (c.workers || []).length, loading: true })
    const [{ count: o }, { count: p }] = await Promise.all([
      supabase.from('orders').select('id', { count: 'exact', head: true }).eq('contractor_id', c.id),
      supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('contractor_id', c.id),
    ])
    setDelInfo({ orders: o ?? 0, accounts: p ?? 0, workers: (c.workers || []).length, loading: false })
  }

  async function confirmDelete() {
    if (!delC || delText !== 'حذف') return
    setDelSaving(true)
    // فصل الطلبات المرتبطة أولاً حتى لا تُحذف (تبقى موجودة بدون مقاول)
    if (delInfo.orders > 0) {
      const { error: oe } = await supabase.from('orders').update({ contractor_id: null }).eq('contractor_id', delC.id)
      if (oe) {
        alert('تعذّر فصل الطلبات المرتبطة: ' + oe.message)
        setDelSaving(false)
        return
      }
    }
    const { error } = await supabase.from('contractors').delete().eq('id', delC.id)
    if (error) {
      alert('خطأ: ' + error.message)
      setDelSaving(false)
      return
    }
    logAction(profile.id, 'contractor_deleted', { contractor_id: delC.id, name: delC.name, workers: delInfo.workers, orders_detached: delInfo.orders })
    setDelC(null)
    setDelText('')
    setDelSaving(false)
    load()
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>المقاولون</h1>
          <p>{contractors.length} مقاول</p>
        </div>
        {isAdmin && <button className="btn btn-amber" onClick={() => setShowForm(true)}>+ إضافة مقاول</button>}
      </div>

      <div className="table-wrap" style={{ display: 'grid', gap: 12 }}>
        {loading && <div className="muted">جارِ التحميل...</div>}
        {!loading && contractors.length === 0 && <div className="card card-pad"><div className="empty-state">لا يوجد مقاولون بعد</div></div>}
        {contractors.map(c => {
          const workers = c.workers || []
          const active = workers.filter(w => w.active)
          const busy = active.filter(w => w.work_status === 'busy').length
          const available = active.filter(w => w.work_status === 'available').length
          return (
            <div key={c.id} className="card card-pad">
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <div style={{ fontWeight: 700, fontFamily: 'var(--font-display)', display: 'flex', alignItems: 'center', gap: 8 }}>
                    {c.name}
                    {c.status === 'suspended' && (
                      <span className="badge" style={{ background: 'var(--bad-soft, #fdecec)', color: 'var(--bad)' }}>موقوف</span>
                    )}
                  </div>
                  <div className="muted" style={{ fontSize: 12.5 }}>{c.code && `كود: ${c.code} · `}{c.phone || 'لا يوجد رقم هاتف'}</div>
                  <div style={{ marginTop: 8, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {(c.contractor_specialties || []).map(cs => (
                      <span key={cs.specialty_id} className="badge" style={{ background: 'var(--surface-sunken)', color: 'var(--ink-soft)' }}>{cs.specialties?.name}</span>
                    ))}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 18, textAlign: 'center' }}>
                  <div><div style={{ fontWeight: 800, fontSize: 18 }}>{active.length}</div><div className="muted" style={{ fontSize: 11.5 }}>عمال</div></div>
                  <div><div style={{ fontWeight: 800, fontSize: 18, color: 'var(--good)' }}>{available}</div><div className="muted" style={{ fontSize: 11.5 }}>متاح</div></div>
                  <div><div style={{ fontWeight: 800, fontSize: 18, color: 'var(--amber)' }}>{busy}</div><div className="muted" style={{ fontSize: 11.5 }}>مشغول</div></div>
                </div>
              </div>
              {isAdmin && (
                <div style={{ display: 'flex', gap: 6, marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--line)' }}>
                  <button className="btn btn-ghost btn-sm" onClick={() => openEdit(c)}>✏️ تعديل</button>
                  <button className="btn btn-danger btn-sm" onClick={() => openDelete(c)}>🗑 حذف</button>
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* إضافة مقاول */}
      {showForm && (
        <div className="modal-backdrop" onClick={() => setShowForm(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header"><h3>إضافة مقاول</h3><button className="modal-close" onClick={() => setShowForm(false)}>×</button></div>
            <form onSubmit={submit}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="field"><label>اسم المقاول</label><input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required /></div>
                  <div className="field"><label>الكود</label><input value={form.code} onChange={e => setForm({ ...form, code: e.target.value })} /></div>
                </div>
                <div className="field"><label>رقم الهاتف</label><input value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} /></div>
                <div className="field">
                  <label>التخصصات</label>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {specialties.map(s => (
                      <label key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 400, fontSize: 13, border: '1px solid var(--line)', borderRadius: 20, padding: '5px 10px', cursor: 'pointer' }}>
                        <input type="checkbox" style={{ width: 'auto' }} checked={form.specialty_ids.includes(s.id)} onChange={() => toggleSpecialty(s.id)} />
                        {s.name}
                      </label>
                    ))}
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-ghost" onClick={() => setShowForm(false)}>إلغاء</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'جارِ الحفظ...' : 'حفظ'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* تعديل مقاول */}
      {editC && (
        <div className="modal-backdrop" onClick={() => setEditC(null)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header"><h3>✏️ تعديل مقاول — {editC.name}</h3><button className="modal-close" onClick={() => setEditC(null)}>×</button></div>
            <div className="modal-body">
              <div className="form-grid">
                <div className="field"><label>اسم المقاول</label><input value={editForm.name} onChange={e => setEditForm({ ...editForm, name: e.target.value })} /></div>
                <div className="field"><label>الكود</label><input value={editForm.code} onChange={e => setEditForm({ ...editForm, code: e.target.value })} /></div>
              </div>
              <div className="form-grid">
                <div className="field"><label>رقم الهاتف</label><input value={editForm.phone} onChange={e => setEditForm({ ...editForm, phone: e.target.value })} /></div>
                <div className="field">
                  <label>الحالة</label>
                  <select value={editForm.status} onChange={e => setEditForm({ ...editForm, status: e.target.value })}>
                    <option value="active">نشط</option>
                    <option value="suspended">موقوف</option>
                  </select>
                </div>
              </div>
              <div className="field">
                <label>التخصصات</label>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {specialties.map(s => (
                    <label key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 400, fontSize: 13, border: '1px solid var(--line)', borderRadius: 20, padding: '5px 10px', cursor: 'pointer' }}>
                      <input type="checkbox" style={{ width: 'auto' }} checked={editForm.specialty_ids.includes(s.id)} onChange={() => toggleEditSpecialty(s.id)} />
                      {s.name}
                    </label>
                  ))}
                </div>
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-ghost" onClick={() => setEditC(null)}>إلغاء</button>
              <button className="btn btn-primary" disabled={editSaving} onClick={saveEdit}>{editSaving ? 'جارِ الحفظ...' : '💾 حفظ التعديلات'}</button>
            </div>
          </div>
        </div>
      )}

      {/* حذف مقاول */}
      {delC && (
        <div className="modal-backdrop" onClick={() => setDelC(null)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header"><h3 style={{ color: 'var(--bad)' }}>🗑 حذف المقاول</h3><button className="modal-close" onClick={() => setDelC(null)}>×</button></div>
            <div className="modal-body">
              <div className="alert alert-bad" style={{ marginBottom: 12 }}>
                هل أنت متأكد من حذف المقاول <b>{delC.name}</b>؟
                {delInfo.loading ? (
                  <div className="muted" style={{ marginTop: 6 }}>جارِ حساب التأثير...</div>
                ) : (
                  <ul style={{ margin: '8px 0 0', paddingInlineStart: 18, lineHeight: 1.9 }}>
                    {delInfo.workers > 0 && <li><b>سيتم حذف {delInfo.workers} عامل</b> تابع له (وسجل حضورهم وإسناداتهم).</li>}
                    {delInfo.orders > 0 && <li>عدد <b>{delInfo.orders}</b> طلب مرتبط — سيتم <b>فصله</b> عن المقاول ويبقى الطلب موجوداً.</li>}
                    {delInfo.accounts > 0 && <li>عدد <b>{delInfo.accounts}</b> حساب دخول مرتبط — سيتم فصله (الحساب يبقى موجوداً).</li>}
                    {delInfo.workers === 0 && delInfo.orders === 0 && delInfo.accounts === 0 && <li>لا يوجد عمال أو طلبات مرتبطة.</li>}
                  </ul>
                )}
                <div style={{ marginTop: 8 }}>لو عايز توقفه مؤقتاً بدل الحذف، استخدم التعديل وغيّر الحالة إلى <b>موقوف</b>.</div>
              </div>
              <div className="field">
                <label>اكتب <b>حذف</b> للتأكيد</label>
                <input value={delText} onChange={e => setDelText(e.target.value)} placeholder="حذف" style={{ maxWidth: 200 }} />
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-ghost" onClick={() => setDelC(null)}>إلغاء</button>
              <button className="btn btn-danger" disabled={delText !== 'حذف' || delSaving || delInfo.loading} onClick={confirmDelete}>
                {delSaving ? 'جارِ الحذف...' : '🗑 حذف المقاول نهائياً'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
