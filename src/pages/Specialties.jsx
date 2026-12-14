import React, { useEffect, useState } from 'react'
import { supabase, logAction } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'

export default function Specialties() {
  const { profile } = useAuth()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState({ name: '', default_duration_normal_minutes: 480, default_duration_urgent_minutes: 120, low_capacity_threshold: 1 })
  const [saving, setSaving] = useState(false)

  async function load() {
    setLoading(true)
    const { data } = await supabase.from('specialties').select('*').order('name')
    setRows(data || [])
    setLoading(false)
  }
  useEffect(() => { load() }, [])

  async function submit(e) {
    e.preventDefault()
    setSaving(true)
    const { error } = await supabase.from('specialties').insert(form)
    if (!error) {
      logAction(profile.id, 'specialty_created', { name: form.name })
      setShowForm(false)
      setForm({ name: '', default_duration_normal_minutes: 480, default_duration_urgent_minutes: 120, low_capacity_threshold: 1 })
      load()
    } else {
      alert('خطأ: ' + error.message)
    }
    setSaving(false)
  }

  async function toggleActive(row) {
    await supabase.from('specialties').update({ active: !row.active }).eq('id', row.id)
    load()
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>التخصصات</h1>
          <p>مدة التنفيذ الافتراضية حسب التخصص والأولوية</p>
        </div>
        <button className="btn btn-amber" onClick={() => setShowForm(true)}>+ إضافة تخصص</button>
      </div>

      <div className="card">
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>التخصص</th><th>مدة أولوية 2 و 3</th><th>مدة أولوية 1</th><th>حد التنبيه الأصفر</th><th>الحالة</th></tr>
            </thead>
            <tbody>
              {loading && <tr><td colSpan={5} className="muted" style={{ padding: 20 }}>جارِ التحميل...</td></tr>}
              {rows.map(r => (
                <tr key={r.id}>
                  <td style={{ fontWeight: 600 }}>{r.name}</td>
                  <td>{(r.default_duration_normal_minutes / 60).toFixed(1)} ساعة</td>
                  <td>{(r.default_duration_urgent_minutes / 60).toFixed(1)} ساعة</td>
                  <td>{r.low_capacity_threshold} عامل</td>
                  <td><button className="btn btn-sm btn-ghost" onClick={() => toggleActive(r)}>{r.active ? 'نشط' : 'موقوف'}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {showForm && (
        <div className="modal-backdrop" onClick={() => setShowForm(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header"><h3>إضافة تخصص</h3><button className="modal-close" onClick={() => setShowForm(false)}>×</button></div>
            <form onSubmit={submit}>
              <div className="modal-body">
                <div className="field"><label>اسم التخصص</label><input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required /></div>
                <div className="form-grid cols-3">
                  <div className="field"><label>مدة أولوية 2 و 3 (دقيقة)</label><input type="number" value={form.default_duration_normal_minutes} onChange={e => setForm({ ...form, default_duration_normal_minutes: +e.target.value })} /></div>
                  <div className="field"><label>مدة أولوية 1 (دقيقة)</label><input type="number" value={form.default_duration_urgent_minutes} onChange={e => setForm({ ...form, default_duration_urgent_minutes: +e.target.value })} /></div>
                  <div className="field"><label>حد التنبيه الأصفر</label><input type="number" value={form.low_capacity_threshold} onChange={e => setForm({ ...form, low_capacity_threshold: +e.target.value })} /></div>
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
    </div>
  )
}
