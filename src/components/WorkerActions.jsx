import React, { useState } from 'react'
import { supabase, logAction } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'

// تعديل / حذف فني من جنب اسمه (المدير و Provider Admin)
export default function WorkerActions({ worker, specialties, onDone }) {
  const { profile } = useAuth()
  const [form, setForm] = useState(null)
  const [busy, setBusy] = useState(false)

  async function save(e) {
    e.preventDefault()
    if (!form.name.trim()) return alert('اسم العامل مطلوب')
    setBusy(true)
    const { data, error } = await supabase.from('workers')
      .update({ name: form.name.trim(), specialty_id: form.specialty_id }).eq('id', worker.id).select('id')
    setBusy(false)
    if (error || !data?.length) return alert('خطأ: ' + (error?.message || 'ليس لديك صلاحية لتعديل العامل'))
    logAction(profile.id, 'worker_updated', { worker_id: worker.id, name: form.name.trim() })
    setForm(null)
    onDone()
  }

  async function remove() {
    if (!window.confirm(`حذف «${worker.name}» نهائياً؟ هيتمسح معاه سجل حضوره.`)) return
    setBusy(true)
    const { data, error } = await supabase.from('workers').delete().eq('id', worker.id).select('id')
    setBusy(false)
    if (error) return alert('خطأ: ' + error.message)
    if (!data?.length) return alert('ماينفعش تحذفه: يا إما متخصص على طلب شغال، يا إما مالكش صلاحية.')
    logAction(profile.id, 'worker_deleted', { worker_id: worker.id, name: worker.name })
    onDone()
  }

  return (
    <>
      <button type="button" className="btn btn-sm btn-ghost" disabled={busy}
        onClick={() => setForm({ name: worker.name, specialty_id: worker.specialty_id })}>✏️ تعديل</button>
      <button type="button" className="btn btn-sm btn-danger" disabled={busy} onClick={remove}>🗑 حذف</button>

      {form && (
        <div className="modal-backdrop" onClick={() => setForm(null)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header"><h3>✏️ تعديل عامل</h3><button type="button" className="modal-close" onClick={() => setForm(null)}>×</button></div>
            <form onSubmit={save}>
              <div className="modal-body">
                <div className="field"><label>اسم العامل</label><input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required /></div>
                <div className="field">
                  <label>التخصص</label>
                  <select value={form.specialty_id} onChange={e => setForm({ ...form, specialty_id: e.target.value })} required>
                    {specialties.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-ghost" onClick={() => setForm(null)}>إلغاء</button>
                <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'جارِ الحفظ...' : 'حفظ'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  )
}
