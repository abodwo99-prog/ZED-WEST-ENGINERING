import React, { useEffect, useState } from 'react'
import { supabase, logAction } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'

// الإجازات الرسمية + إعدادات الشيفت
// أيام الإجازة مابتتحسبش من مهلة الطلبات، ومواعيد الطلبات المفتوحة بتتحسب تاني تلقائي بعد أي تعديل.
const DAYS = [
  { v: 6, label: 'السبت' }, { v: 0, label: 'الأحد' }, { v: 1, label: 'الاثنين' }, { v: 2, label: 'الثلاثاء' },
  { v: 3, label: 'الأربعاء' }, { v: 4, label: 'الخميس' }, { v: 5, label: 'الجمعة' },
]

export default function Holidays() {
  const { profile } = useAuth()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState({ holiday_date: '', name: '' })
  const [saving, setSaving] = useState(false)
  const [cal, setCal] = useState(null)
  const [calSaving, setCalSaving] = useState(false)
  const [msg, setMsg] = useState('')

  async function load() {
    setLoading(true)
    const [{ data: h }, { data: c }] = await Promise.all([
      supabase.from('holidays').select('*').order('holiday_date', { ascending: false }),
      supabase.from('work_calendar').select('*').eq('id', 1).maybeSingle(),
    ])
    setRows(h || [])
    if (c) setCal({ ...c, shift_start: String(c.shift_start).slice(0, 5) })
    setLoading(false)
  }
  useEffect(() => { load() }, [])

  async function addHoliday(e) {
    e.preventDefault()
    setSaving(true)
    const { error } = await supabase.from('holidays').insert({ holiday_date: form.holiday_date, name: form.name.trim() })
    if (error) alert('خطأ: ' + (error.code === '23505' ? 'اليوم ده متسجل كإجازة بالفعل' : error.message))
    else {
      logAction(profile.id, 'holiday_added', { date: form.holiday_date, name: form.name })
      setForm({ holiday_date: '', name: '' })
      setMsg('تم الحفظ — مواعيد الطلبات المفتوحة اتحسبت تاني.')
      load()
    }
    setSaving(false)
  }

  async function removeHoliday(row) {
    if (!window.confirm(`حذف إجازة ${row.name}؟`)) return
    const { error } = await supabase.from('holidays').delete().eq('id', row.id)
    if (error) return alert('خطأ: ' + error.message)
    logAction(profile.id, 'holiday_deleted', { date: row.holiday_date, name: row.name })
    setMsg('تم الحذف — مواعيد الطلبات المفتوحة اتحسبت تاني.')
    load()
  }

  function toggleDay(v) {
    const set = new Set(cal.weekend_days || [])
    set.has(v) ? set.delete(v) : set.add(v)
    setCal({ ...cal, weekend_days: [...set].sort() })
  }

  async function saveCalendar() {
    setCalSaving(true)
    const { error } = await supabase.from('work_calendar').update({
      shift_start: cal.shift_start,
      shift_hours: Number(cal.shift_hours) || 8,
      weekend_days: cal.weekend_days || [],
      updated_at: new Date().toISOString(),
    }).eq('id', 1)
    if (error) alert('خطأ: ' + error.message)
    else {
      logAction(profile.id, 'work_calendar_updated', { shift_start: cal.shift_start, shift_hours: cal.shift_hours, weekend_days: cal.weekend_days })
      setMsg('تم حفظ إعدادات الشيفت — مواعيد الطلبات المفتوحة اتحسبت تاني.')
      load()
    }
    setCalSaving(false)
  }

  const fmt = d => new Date(d + 'T00:00:00').toLocaleDateString('ar-EG', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>الإجازات الرسمية</h1>
          <p>أيام الإجازة مابتتحسبش من مهلة الطلبات</p>
        </div>
      </div>

      {msg && <div className="alert alert-info" style={{ marginBottom: 16 }}>{msg}</div>}

      <div className="card card-pad" style={{ marginBottom: 20 }}>
        <div className="section-title" style={{ marginTop: 0 }}>⏰ مهلة الطلبات حسب الأولوية</div>
        <div className="muted" style={{ fontSize: 13.5, lineHeight: 1.9 }}>
          <div>أولوية 1 = 24 ساعة (يوم عمل واحد)</div>
          <div>أولوية 2 = 72 ساعة (3 أيام عمل)</div>
          <div>أولوية 3 = 120 ساعة (5 أيام عمل)</div>
        </div>
        {cal && (
          <>
            <div className="form-grid" style={{ marginTop: 14 }}>
              <div className="field"><label>بداية الشيفت</label>
                <input type="time" value={cal.shift_start} onChange={e => setCal({ ...cal, shift_start: e.target.value })} />
              </div>
              <div className="field"><label>عدد ساعات الشيفت في اليوم</label>
                <input type="number" min={1} max={24} step={0.5} value={cal.shift_hours} onChange={e => setCal({ ...cal, shift_hours: e.target.value })} />
              </div>
            </div>
            <div className="field"><label>الإجازة الأسبوعية (الجمعة والسبت افتراضياً)</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
                {DAYS.map(d => (
                  <label key={d.v} style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 500 }}>
                    <input type="checkbox" checked={(cal.weekend_days || []).includes(d.v)} onChange={() => toggleDay(d.v)} />
                    {d.label}
                  </label>
                ))}
              </div>
            </div>
            <button className="btn btn-primary" onClick={saveCalendar} disabled={calSaving}>{calSaving ? 'جارِ الحفظ...' : '💾 حفظ إعدادات الشيفت'}</button>
          </>
        )}
      </div>

      <div className="card card-pad" style={{ marginBottom: 20 }}>
        <div className="section-title" style={{ marginTop: 0 }}>+ إضافة إجازة رسمية</div>
        <form onSubmit={addHoliday} className="form-grid">
          <div className="field"><label>التاريخ</label>
            <input type="date" value={form.holiday_date} onChange={e => setForm({ ...form, holiday_date: e.target.value })} required />
          </div>
          <div className="field"><label>اسم الإجازة</label>
            <input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="مثال: عيد الفطر" required />
          </div>
          <div><button className="btn btn-amber" type="submit" disabled={saving}>{saving ? 'جارِ الحفظ...' : '+ إضافة'}</button></div>
        </form>
      </div>

      <div className="card">
        <div className="table-wrap">
          <table>
            <thead><tr><th>التاريخ</th><th>الإجازة</th><th></th></tr></thead>
            <tbody>
              {loading && <tr><td colSpan={3} className="muted" style={{ padding: 20 }}>جارِ التحميل...</td></tr>}
              {!loading && rows.length === 0 && <tr><td colSpan={3} className="muted" style={{ padding: 20 }}>مفيش إجازات متسجلة.</td></tr>}
              {rows.map(r => (
                <tr key={r.id}>
                  <td>{fmt(r.holiday_date)}</td>
                  <td style={{ fontWeight: 600 }}>{r.name}</td>
                  <td><button className="btn btn-sm btn-danger" onClick={() => removeHoliday(r)}>حذف</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
