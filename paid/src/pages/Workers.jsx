import React, { useEffect, useState } from 'react'
import { supabase, logAction } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import { isProviderRole, hasAnyRole } from '../lib/roles'

const WORK_STATUS_LABELS = { available: 'متاح', busy: 'مشغول', waiting: 'في انتظار', unavailable: 'غير متاح' }
const WORK_STATUS_COLOR = { available: 'green', busy: 'amber', waiting: 'amber', unavailable: 'red' }

export default function Workers() {
  const { profile } = useAuth()
  const isAdmin = profile?.role === 'admin'
  const canWrite = isAdmin || hasAnyRole(profile?.role, ['provider_admin'])
  const [workers, setWorkers] = useState([])
  const [specialties, setSpecialties] = useState([])
  const [contractors, setContractors] = useState([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState({ name: '', code: '', specialty_id: '', contractor_id: profile?.contractor_id || '', phone: '' })
  const [saving, setSaving] = useState(false)

  // تعديل عامل
  const [editW, setEditW] = useState(null)
  const [editForm, setEditForm] = useState({ name: '', code: '', specialty_id: '', contractor_id: '', phone: '', work_status: 'unavailable', active: true })
  const [editSaving, setEditSaving] = useState(false)

  // حذف عامل
  const [delW, setDelW] = useState(null)
  const [delText, setDelText] = useState('')
  const [delSaving, setDelSaving] = useState(false)
  const [delInfo, setDelInfo] = useState({ attendance: 0, assignments: 0, loading: false })

  async function load() {
    setLoading(true)
    let q = supabase.from('workers').select('*, specialties(name), contractors(name)').order('created_at', { ascending: false })
    if (isProviderRole(profile?.role)) q = q.eq('contractor_id', profile.contractor_id)
    const [{ data: w }, { data: s }, { data: c }] = await Promise.all([
      q,
      supabase.from('specialties').select('id, name').eq('active', true).order('name'),
      supabase.from('contractors').select('id, name'),
    ])
    setWorkers(w || [])
    setSpecialties(s || [])
    setContractors(c || [])
    setLoading(false)
  }

  useEffect(() => { load() }, [profile])

  async function submit(e) {
    e.preventDefault()
    setSaving(true)
    const payload = {
      ...form,
      contractor_id: isProviderRole(profile.role) ? profile.contractor_id : form.contractor_id,
    }
    const { error } = await supabase.from('workers').insert(payload)
    if (!error) {
      logAction(profile.id, 'worker_created', { name: form.name })
      setShowForm(false)
      setForm({ name: '', code: '', specialty_id: '', contractor_id: profile?.contractor_id || '', phone: '' })
      load()
    } else {
      alert('خطأ: ' + error.message)
    }
    setSaving(false)
  }

  async function toggleActive(worker) {
    await supabase.from('workers').update({ active: !worker.active }).eq('id', worker.id)
    load()
  }

  function openEdit(w) {
    setEditW(w)
    setEditForm({
      name: w.name || '',
      code: w.code || '',
      specialty_id: w.specialty_id || '',
      contractor_id: w.contractor_id || '',
      phone: w.phone || '',
      work_status: w.work_status || 'unavailable',
      active: w.active !== false,
    })
  }

  async function saveEdit() {
    if (!editW) return
    if (!editForm.name.trim()) { alert('اسم العامل مطلوب'); return }
    if (!editForm.specialty_id) { alert('اختر التخصص'); return }
    if (isAdmin && !editForm.contractor_id) { alert('اختر المقاول'); return }
    setEditSaving(true)
    const update = {
      name: editForm.name.trim(),
      code: editForm.code.trim() || null,
      specialty_id: editForm.specialty_id || null,
      phone: editForm.phone.trim() || null,
      work_status: editForm.work_status,
      active: editForm.active,
    }
    // المقاول لا يمكنه نقل العامل لمقاول آخر
    if (isAdmin) update.contractor_id = editForm.contractor_id || null
    const { error } = await supabase.from('workers').update(update).eq('id', editW.id)
    if (error) {
      alert('خطأ: ' + error.message)
      setEditSaving(false)
      return
    }
    logAction(profile.id, 'worker_updated', { worker_id: editW.id, name: editForm.name })
    setEditW(null)
    setEditSaving(false)
    load()
  }

  async function openDelete(w) {
    setDelW(w)
    setDelText('')
    setDelInfo({ attendance: 0, assignments: 0, loading: true })
    const [{ count: att }, { count: asg }] = await Promise.all([
      supabase.from('attendance').select('id', { count: 'exact', head: true }).eq('worker_id', w.id),
      supabase.from('order_workers').select('worker_id', { count: 'exact', head: true }).eq('worker_id', w.id),
    ])
    setDelInfo({ attendance: att ?? 0, assignments: asg ?? 0, loading: false })
  }

  async function confirmDelete() {
    if (!delW || delText !== 'حذف') return
    setDelSaving(true)
    const { data: gone, error } = await supabase.from('workers').delete().eq('id', delW.id).select('id')
    if (error || !gone?.length) {
      alert('خطأ: ' + (error?.message || 'ماينفعش تحذفه: يا إما متخصص على طلب شغال، يا إما مالكش صلاحية.'))
      setDelSaving(false)
      return
    }
    logAction(profile.id, 'worker_deleted', { worker_id: delW.id, name: delW.name, attendance: delInfo.attendance, assignments: delInfo.assignments })
    setDelW(null)
    setDelText('')
    setDelSaving(false)
    load()
  }

  const colCount = 5 + (isAdmin ? 1 : 0) + (canWrite ? 1 : 0)

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>العمال</h1>
          <p>{workers.length} عامل مسجل</p>
        </div>
        {canWrite && <button className="btn btn-amber" onClick={() => setShowForm(true)}>+ إضافة عامل</button>}
      </div>

      <div className="card">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>الاسم</th>
                <th>الكود</th>
                <th>التخصص</th>
                {isAdmin && <th>المقاول</th>}
                <th>الحالة</th>
                <th>نشط</th>
                {canWrite && <th>إجراءات</th>}
              </tr>
            </thead>
            <tbody>
              {loading && <tr><td colSpan={colCount} className="muted" style={{ padding: 20 }}>جارِ التحميل...</td></tr>}
              {!loading && workers.length === 0 && <tr><td colSpan={colCount}><div className="empty-state">لا يوجد عمال — أضف أول عامل</div></td></tr>}
              {workers.map(w => (
                <tr key={w.id}>
                  <td style={{ fontWeight: 600 }}>{w.name}</td>
                  <td className="muted">{w.code || '—'}</td>
                  <td>{w.specialties?.name}</td>
                  {isAdmin && <td>{w.contractors?.name}</td>}
                  <td><span className={`badge badge-capacity-${WORK_STATUS_COLOR[w.work_status]}`}>{WORK_STATUS_LABELS[w.work_status]}</span></td>
                  <td>
                    {canWrite ? (
                      <button className="btn btn-sm btn-ghost" onClick={() => toggleActive(w)}>{w.active ? 'إيقاف' : 'تفعيل'}</button>
                    ) : (w.active ? 'نشط' : 'موقوف')}
                  </td>
                  {canWrite && (
                    <td>
                      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                        <button className="btn btn-ghost btn-sm" onClick={() => openEdit(w)}>✏️ تعديل</button>
                        {canWrite && <button className="btn btn-danger btn-sm" onClick={() => openDelete(w)}>🗑 حذف</button>}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* إضافة عامل */}
      {showForm && (
        <div className="modal-backdrop" onClick={() => setShowForm(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header"><h3>إضافة عامل</h3><button className="modal-close" onClick={() => setShowForm(false)}>×</button></div>
            <form onSubmit={submit}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="field"><label>اسم العامل</label><input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required /></div>
                  <div className="field"><label>الكود</label><input value={form.code} onChange={e => setForm({ ...form, code: e.target.value })} /></div>
                </div>
                <div className="form-grid">
                  <div className="field">
                    <label>التخصص</label>
                    <select value={form.specialty_id} onChange={e => setForm({ ...form, specialty_id: e.target.value })} required>
                      <option value="">اختر...</option>
                      {specialties.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  </div>
                  {isAdmin && (
                    <div className="field">
                      <label>المقاول</label>
                      <select value={form.contractor_id} onChange={e => setForm({ ...form, contractor_id: e.target.value })} required>
                        <option value="">اختر...</option>
                        {contractors.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                    </div>
                  )}
                </div>
                <div className="field"><label>رقم الهاتف (اختياري)</label><input value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} /></div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-ghost" onClick={() => setShowForm(false)}>إلغاء</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'جارِ الحفظ...' : 'حفظ'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* تعديل عامل */}
      {editW && (
        <div className="modal-backdrop" onClick={() => setEditW(null)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header"><h3>✏️ تعديل عامل — {editW.name}</h3><button className="modal-close" onClick={() => setEditW(null)}>×</button></div>
            <div className="modal-body">
              <div className="form-grid">
                <div className="field"><label>اسم العامل</label><input value={editForm.name} onChange={e => setEditForm({ ...editForm, name: e.target.value })} /></div>
                <div className="field"><label>الكود</label><input value={editForm.code} onChange={e => setEditForm({ ...editForm, code: e.target.value })} /></div>
              </div>
              <div className="form-grid">
                <div className="field">
                  <label>التخصص</label>
                  <select value={editForm.specialty_id} onChange={e => setEditForm({ ...editForm, specialty_id: e.target.value })}>
                    <option value="">اختر...</option>
                    {specialties.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </div>
                {isAdmin && (
                  <div className="field">
                    <label>المقاول</label>
                    <select value={editForm.contractor_id} onChange={e => setEditForm({ ...editForm, contractor_id: e.target.value })}>
                      <option value="">اختر...</option>
                      {contractors.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </div>
                )}
              </div>
              <div className="form-grid">
                <div className="field"><label>رقم الهاتف</label><input value={editForm.phone} onChange={e => setEditForm({ ...editForm, phone: e.target.value })} /></div>
                <div className="field">
                  <label>حالة العمل</label>
                  <select value={editForm.work_status} onChange={e => setEditForm({ ...editForm, work_status: e.target.value })}>
                    {Object.entries(WORK_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </div>
              </div>
              <div className="field" style={{ marginBottom: 0 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                  <input type="checkbox" checked={editForm.active} onChange={e => setEditForm({ ...editForm, active: e.target.checked })} />
                  العامل نشط
                </label>
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-ghost" onClick={() => setEditW(null)}>إلغاء</button>
              <button className="btn btn-primary" disabled={editSaving} onClick={saveEdit}>{editSaving ? 'جارِ الحفظ...' : '💾 حفظ التعديلات'}</button>
            </div>
          </div>
        </div>
      )}

      {/* حذف عامل */}
      {delW && (
        <div className="modal-backdrop" onClick={() => setDelW(null)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header"><h3 style={{ color: 'var(--bad)' }}>🗑 حذف العامل</h3><button className="modal-close" onClick={() => setDelW(null)}>×</button></div>
            <div className="modal-body">
              <div className="alert alert-bad" style={{ marginBottom: 12 }}>
                هل أنت متأكد من حذف العامل <b>{delW.name}</b>؟
                {delInfo.loading ? (
                  <div className="muted" style={{ marginTop: 6 }}>جارِ حساب التأثير...</div>
                ) : (
                  <ul style={{ margin: '8px 0 0', paddingInlineStart: 18, lineHeight: 1.9 }}>
                    {delInfo.attendance > 0 && <li><b>سيتم حذف {delInfo.attendance} سجل حضور</b> خاص به.</li>}
                    {delInfo.assignments > 0 && <li><b>سيتم حذف {delInfo.assignments} إسناد</b> له في الطلبات (الطلبات نفسها تبقى موجودة).</li>}
                    {delInfo.attendance === 0 && delInfo.assignments === 0 && <li>لا يوجد سجل حضور أو إسنادات مرتبطة به.</li>}
                  </ul>
                )}
                <div style={{ marginTop: 8 }}>لو عايز توقفه مؤقتاً بدل الحذف، اضغط <b>إيقاف</b> في عمود "نشط".</div>
              </div>
              <div className="field">
                <label>اكتب <b>حذف</b> للتأكيد</label>
                <input value={delText} onChange={e => setDelText(e.target.value)} placeholder="حذف" style={{ maxWidth: 200 }} />
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-ghost" onClick={() => setDelW(null)}>إلغاء</button>
              <button className="btn btn-danger" disabled={delText !== 'حذف' || delSaving || delInfo.loading} onClick={confirmDelete}>
                {delSaving ? 'جارِ الحذف...' : '🗑 حذف العامل نهائياً'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
