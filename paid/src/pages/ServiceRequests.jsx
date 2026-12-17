import React, { useEffect, useMemo, useState } from 'react'
import { supabase, logAction } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'

export const SR_STATUS = {
  open: ['مفتوح', 'var(--accent)', 'var(--orange-tint)'],
  scheduled: ['مجدول', 'var(--chip-text)', 'var(--line)'],
  in_progress: ['جاري التنفيذ', 'var(--amber)', 'var(--orange-tint)'],
  completed: ['تم', 'var(--good)', 'var(--good-soft)'],
  cancelled: ['ملغي', 'var(--bad)', 'var(--bad-soft)'],
}
const TIME_SLOTS = ['8:00 – 10:00', '10:00 – 12:00', '12:00 – 14:00', '14:00 – 16:00', '16:00 – 18:00']
const today = () => new Date().toISOString().slice(0, 10)
const EMPTY = { location: '', service: '', sr_date: '', time_slot: '', description: '', feedback_tech: '', status: 'open', case_open_date: today(), tech_name: '', number: '', materials: '', cost: '' }
const fmtDate = d => d ? new Date(d).toLocaleDateString('ar-EG', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'
const money = n => (n === null || n === undefined || n === '') ? '—' : Number(n).toLocaleString('ar-EG')

function StatusPill({ status }) {
  const [label, color, bg] = SR_STATUS[status] || [status, 'var(--muted)', 'var(--line)']
  return <span className="badge" style={{ color, background: bg, border: '1px solid ' + color, fontWeight: 700 }}>{label}</span>
}

export default function ServiceRequests() {
  const { profile } = useAuth()
  const canEdit = ['admin', 'fm_admin', 'fm_dispatcher'].includes(profile?.role)
  const canDelete = profile?.role === 'admin'
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [editing, setEditing] = useState(null) // null | {} (جديد) | صف
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let stale = false
    ;(async () => {
      setLoading(true)
      const { data, error } = await supabase.from('service_requests').select('*').order('case_open_date', { ascending: false }).order('sr_number', { ascending: false }).limit(2000)
      if (stale) return
      if (error) alert('خطأ في تحميل الـ SR: ' + error.message)
      setRows(data || [])
      setLoading(false)
    })()
    return () => { stale = true }
  }, [reload])

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase()
    return rows.filter(r => (!status || r.status === status) && (!t ||
      [r.location, r.service, r.description, r.feedback_tech, r.tech_name, r.number, r.materials, 'sr-' + r.sr_number].some(v => (v || '').toLowerCase().includes(t))))
  }, [rows, q, status])
  const total = shown.reduce((a, r) => a + (Number(r.cost) || 0), 0)

  async function remove(r) {
    if (!window.confirm(`تمسح SR-${r.sr_number}؟ مفيش رجوع.`)) return
    const { error } = await supabase.from('service_requests').delete().eq('id', r.id)
    if (error) return alert('خطأ: ' + error.message)
    logAction(profile.id, 'sr_deleted', { sr_number: r.sr_number, location: r.location })
    setReload(n => n + 1)
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>SR — Service Requests</h1>
          <p>{shown.length} سجل{total ? ` • إجمالي التكلفة ${money(total)} ج.م` : ''}</p>
        </div>
        {canEdit && <button className="btn btn-primary" onClick={() => setEditing({ ...EMPTY, case_open_date: today() })}>+ إضافة SR</button>}
      </div>

      <div className="card card-pad" style={{ marginBottom: 14, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <input style={{ flex: '1 1 260px' }} placeholder="بحث: Location / Service / Tech / Number / Materials / Description…" value={q} onChange={e => setQ(e.target.value)} />
        <select value={status} onChange={e => setStatus(e.target.value)}>
          <option value="">كل الحالات</option>
          {Object.entries(SR_STATUS).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}
        </select>
      </div>

      <div className="card">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>SR</th><th>Location</th><th>Service</th><th>Date</th><th>Time slot</th><th>Description</th><th>Feedback tech</th>
                <th>Status</th><th>Case open date</th><th>Tech name</th><th>Number</th><th>Materials</th><th>Cost</th>{canEdit && <th></th>}
              </tr>
            </thead>
            <tbody>
              {loading && <tr><td colSpan={14} className="muted">جارِ التحميل…</td></tr>}
              {!loading && shown.length === 0 && <tr><td colSpan={14}><div className="empty-state">لا توجد سجلات</div></td></tr>}
              {shown.map(r => (
                <tr key={r.id}>
                  <td style={{ fontWeight: 700 }}>SR-{r.sr_number}</td>
                  <td>{r.location || '—'}</td>
                  <td>{r.service || '—'}</td>
                  <td>{fmtDate(r.sr_date)}</td>
                  <td>{r.time_slot || '—'}</td>
                  <td style={{ maxWidth: 240, whiteSpace: 'pre-wrap' }}>{r.description || '—'}</td>
                  <td style={{ maxWidth: 200, whiteSpace: 'pre-wrap' }}>{r.feedback_tech || '—'}</td>
                  <td><StatusPill status={r.status} /></td>
                  <td>{fmtDate(r.case_open_date)}</td>
                  <td>{r.tech_name || '—'}</td>
                  <td>{r.number || '—'}</td>
                  <td style={{ maxWidth: 200, whiteSpace: 'pre-wrap' }}>{r.materials || '—'}</td>
                  <td>{money(r.cost)}</td>
                  {canEdit && (
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <button className="btn btn-ghost btn-sm" onClick={() => setEditing(r)}>تعديل</button>
                      {canDelete && <button className="btn btn-ghost btn-sm" style={{ color: 'var(--bad)' }} onClick={() => remove(r)}>حذف</button>}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {editing && <SrForm row={editing} actorId={profile.id} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); setReload(n => n + 1) }} />}
    </div>
  )
}

function SrForm({ row, actorId, onClose, onSaved }) {
  const isNew = !row.id
  const [f, setF] = useState({ ...EMPTY, ...Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v ?? ''])) })
  const [saving, setSaving] = useState(false)
  const set = k => e => setF({ ...f, [k]: e.target.value })

  async function save(e) {
    e.preventDefault()
    setSaving(true)
    const payload = {
      location: f.location.trim(), service: f.service.trim(), sr_date: f.sr_date || null, time_slot: f.time_slot || null,
      description: f.description || null, feedback_tech: f.feedback_tech || null, status: f.status,
      case_open_date: f.case_open_date || today(), tech_name: f.tech_name.trim() || null, number: f.number.trim() || null,
      materials: f.materials || null, cost: f.cost === '' ? null : Number(f.cost),
    }
    const res = isNew
      ? await supabase.from('service_requests').insert({ ...payload, created_by: actorId }).select('sr_number').single()
      : await supabase.from('service_requests').update(payload).eq('id', row.id).select('sr_number').single()
    setSaving(false)
    if (res.error) return alert('خطأ: ' + res.error.message)
    logAction(actorId, isNew ? 'sr_created' : 'sr_updated', { sr_number: res.data?.sr_number, location: payload.location, status: payload.status })
    onSaved()
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal wide" onClick={e => e.stopPropagation()}>
        <div className="modal-header"><h3>{isNew ? 'إضافة SR' : `تعديل SR-${row.sr_number}`}</h3><button type="button" className="modal-close" onClick={onClose}>×</button></div>
        <form onSubmit={save}>
          <div className="modal-body" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0 14px' }}>
            <div className="field"><label>Location</label><input value={f.location} onChange={set('location')} required /></div>
            <div className="field"><label>Service</label><input value={f.service} onChange={set('service')} required /></div>
            <div className="field"><label>Date</label><input type="date" value={f.sr_date} onChange={set('sr_date')} /></div>
            <div className="field"><label>Time slot</label>
              <input list="sr-slots" value={f.time_slot} onChange={set('time_slot')} placeholder="اختار أو اكتب" />
              <datalist id="sr-slots">{TIME_SLOTS.map(t => <option key={t} value={t} />)}</datalist>
            </div>
            <div className="field"><label>Status</label>
              <select value={f.status} onChange={set('status')}>{Object.entries(SR_STATUS).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}</select>
            </div>
            <div className="field"><label>Case open date</label><input type="date" value={f.case_open_date} onChange={set('case_open_date')} required /></div>
            <div className="field"><label>Tech name</label><input value={f.tech_name} onChange={set('tech_name')} /></div>
            <div className="field"><label>Number</label><input value={f.number} onChange={set('number')} /></div>
            <div className="field"><label>Cost (ج.م)</label><input type="number" min="0" step="0.01" value={f.cost} onChange={set('cost')} /></div>
            <div className="field" style={{ gridColumn: '1 / -1' }}><label>Description</label><textarea rows={3} value={f.description} onChange={set('description')} /></div>
            <div className="field" style={{ gridColumn: '1 / -1' }}><label>Feedback tech</label><textarea rows={2} value={f.feedback_tech} onChange={set('feedback_tech')} /></div>
            <div className="field" style={{ gridColumn: '1 / -1' }}><label>Materials</label><textarea rows={2} value={f.materials} onChange={set('materials')} /></div>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-ghost" onClick={onClose}>إلغاء</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'جارِ الحفظ...' : 'حفظ'}</button>
          </div>
        </form>
      </div>
    </div>
  )
}
