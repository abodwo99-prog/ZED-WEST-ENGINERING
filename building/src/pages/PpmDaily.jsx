import React, { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import { prepareFile } from '../lib/media'

const STATUS_LABEL = { pending: 'لم تتم بعد', done: 'تمت', not_done: 'لم تتم' }
const STATUS_BADGE = { pending: 'pending', done: 'done', not_done: 'postponed' }
const FREQ_LABEL = { Monthly: 'شهري', Quarterly: 'ربع سنوي', Biannual: 'نصف سنوي', Annual: 'سنوي', Weekly: 'أسبوعي', Daily: 'يومي' }

function ymd(d) {
  const z = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`
}
function shift(dateStr, days) {
  const d = new Date(dateStr + 'T12:00:00')
  d.setDate(d.getDate() + days)
  return ymd(d)
}

function TaskCard({ task, canWork, onChanged }) {
  const it = task.ppm_items || {}
  const [note, setNote] = useState(task.note || '')
  const [busy, setBusy] = useState(false)
  const [date, setDate] = useState(task.due_date)

  async function setStatus(status, photo = null) {
    setBusy(true)
    const { error } = await supabase.rpc('ppm_set_task', { p_id: task.id, p_status: status, p_note: note, p_photo: photo })
    setBusy(false)
    if (error) { alert('خطأ: ' + error.message); return }
    onChanged()
  }

  async function upload(e) {
    const original = e.target.files?.[0]
    e.target.value = ''
    if (!original) return
    setBusy(true)
    try {
      const file = await prepareFile(original)
      if (file.size > 10 * 1024 * 1024) { alert('أقصى حجم للصورة 10 ميجا'); setBusy(false); return }
      const ext = (file.name.split('.').pop() || 'jpg').replace(/[^a-zA-Z0-9]/g, '').slice(0, 5)
      const path = `${task.id}-${Date.now()}.${ext}`
      const { error } = await supabase.storage.from('ppm-photos').upload(path, file)
      if (error) { alert('خطأ: ' + error.message); setBusy(false); return }
      const { data } = supabase.storage.from('ppm-photos').getPublicUrl(path)
      await setStatus(task.status, data.publicUrl)
    } catch (err) {
      alert('خطأ: ' + (err.message || err))
      setBusy(false)
    }
  }

  async function move() {
    if (!date || date === task.due_date) return
    setBusy(true)
    const { error } = await supabase.rpc('ppm_move_task', { p_id: task.id, p_date: date })
    setBusy(false)
    if (error) { alert('خطأ: ' + error.message); return }
    onChanged()
  }

  return (
    <div className="card card-pad" style={{ marginBottom: 8 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 800 }} dir="ltr">{it.equipment}{it.qty ? ` × ${it.qty}` : ''}</div>
          <div className="muted" style={{ fontSize: 13, marginTop: 2 }} dir="ltr">{it.activity}</div>
          <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
            {FREQ_LABEL[it.frequency] || it.frequency}{it.duration ? ` — المدة: ${it.duration}` : ''}
          </div>
        </div>
        <span className={'badge ' + STATUS_BADGE[task.status]}>{STATUS_LABEL[task.status]}</span>
      </div>

      {canWork ? (
        <div style={{ marginTop: 10 }}>
          <input value={note} onChange={e => setNote(e.target.value)} placeholder="ملاحظة (اختياري)" />
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8, alignItems: 'center' }}>
            <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => { if (window.confirm('تأكيد: المهمة اتنفذت فعلا؟')) setStatus('done') }}>✓ تمت</button>
            <button className="btn btn-danger btn-sm" disabled={busy} onClick={() => { if (!note.trim()) { alert('اكتب سبب عدم التنفيذ في الملاحظة الأول'); return } if (window.confirm('تأكيد: المهمة لم تتم؟')) setStatus('not_done') }}>✗ لم تتم</button>
            {task.status !== 'pending' && <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setStatus('pending')}>إعادة فتح</button>}
            <label className="btn btn-ghost btn-sm" style={{ margin: 0 }}>
              📷 صورة
              <input type="file" accept="image/*" onChange={upload} disabled={busy} style={{ display: 'none' }} />
            </label>
            <span style={{ display: 'flex', gap: 4, alignItems: 'center', marginInlineStart: 'auto' }}>
              <input type="date" value={date} onChange={e => setDate(e.target.value)} style={{ width: 150 }} />
              <button className="btn btn-ghost btn-sm" disabled={busy || date === task.due_date} onClick={move}>نقل</button>
            </span>
          </div>
        </div>
      ) : (
        task.note && <div style={{ marginTop: 8, fontSize: 13 }}>{task.note}</div>
      )}
      {task.photo_url && (
        <a href={task.photo_url} target="_blank" rel="noreferrer">
          <img src={task.photo_url} alt="" style={{ marginTop: 8, maxHeight: 110, borderRadius: 8, border: '1px solid var(--line)' }} />
        </a>
      )}
    </div>
  )
}

export default function PpmDaily() {
  const { profile } = useAuth()
  const canWork = !!profile && profile.active !== false && profile.role !== 'viewer'
  const isAdmin = profile?.role === 'admin'
  const today = ymd(new Date())
  const [date, setDate] = useState(today)
  const [building, setBuilding] = useState('')
  const [filter, setFilter] = useState('all')
  const [buildings, setBuildings] = useState([])
  const [tasks, setTasks] = useState([])
  const [loading, setLoading] = useState(true)
  const [year, setYear] = useState(new Date().getFullYear() + 1)
  const [genBusy, setGenBusy] = useState(false)
  const [error, setError] = useState('')

  // أول فتح: لو النهارده مفيهوش مهام نروح لأقرب يوم فيه مهام
  useEffect(() => {
    (async () => {
      const { count } = await supabase.from('ppm_tasks').select('id', { count: 'exact', head: true }).eq('due_date', today)
      if (count) return
      const { data } = await supabase.from('ppm_tasks').select('due_date').gte('due_date', today).order('due_date').limit(1)
      if (data && data[0]) setDate(data[0].due_date)
    })()
  }, [])

  useEffect(() => {
    supabase.from('ppm_buildings').select('code').order('sort').then(({ data }) => setBuildings((data || []).map(b => b.code)))
  }, [])

  async function load() {
    setLoading(true); setError('')
    let q = supabase.from('ppm_tasks')
      .select('id, building, due_date, status, note, photo_url, ppm_items(system_type, area, equipment, qty, activity, frequency, duration, item_no)')
      .order('building').limit(2000)
    if (filter === 'overdue') q = q.lt('due_date', today).eq('status', 'pending').order('due_date')
    else q = q.eq('due_date', date)
    if (building) q = q.eq('building', building)
    const { data, error: err } = await q
    if (err) setError(err.message)
    setTasks(data || [])
    setLoading(false)
  }
  useEffect(() => { load() }, [date, building, filter])

  const shown = useMemo(() => tasks.filter(t => filter === 'all' || filter === 'overdue' || t.status === filter), [tasks, filter])
  const counts = useMemo(() => {
    const c = { pending: 0, done: 0, not_done: 0 }
    tasks.forEach(t => { c[t.status] = (c[t.status] || 0) + 1 })
    return c
  }, [tasks])

  // تجميع: مبنى ← نوع النظام ← المنطقة
  const groups = useMemo(() => {
    const m = new Map()
    shown.forEach(t => {
      const it = t.ppm_items || {}
      if (!m.has(t.building)) m.set(t.building, [])
      m.get(t.building).push(t)
    })
    m.forEach(list => list.sort((a, b) => {
      const x = a.ppm_items || {}, y = b.ppm_items || {}
      return String(x.system_type).localeCompare(String(y.system_type)) || String(x.area || '').localeCompare(String(y.area || '')) || (x.item_no || 0) - (y.item_no || 0)
    }))
    return [...m.entries()]
  }, [shown])

  async function generate() {
    if (!window.confirm(`توليد مهام سنة ${year} لكل المباني؟ (المهام الموجودة ما بتتغيرش)`)) return
    setGenBusy(true)
    const { data, error: err } = await supabase.rpc('ppm_generate_year', { p_year: Number(year) })
    setGenBusy(false)
    if (err) { alert('خطأ: ' + err.message); return }
    alert(`تم توليد ${data} مهمة جديدة`)
    load()
  }

  return (
    <div style={{ textAlign: 'start' }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: 12 }}>
        <div className="field" style={{ marginBottom: 0 }}>
          <label>اليوم</label>
          <div style={{ display: 'flex', gap: 4 }}>
            <button className="btn btn-ghost btn-sm" onClick={() => { setFilter('all'); setDate(shift(date, -1)) }}>‹</button>
            <input type="date" value={date} onChange={e => { setFilter('all'); setDate(e.target.value || today) }} style={{ width: 150 }} />
            <button className="btn btn-ghost btn-sm" onClick={() => { setFilter('all'); setDate(shift(date, 1)) }}>›</button>
            <button className="btn btn-ghost btn-sm" onClick={() => { setFilter('all'); setDate(today) }}>النهارده</button>
          </div>
        </div>
        <div className="field" style={{ marginBottom: 0 }}>
          <label>المبنى</label>
          <select value={building} onChange={e => setBuilding(e.target.value)}>
            <option value="">كل المباني</option>
            {buildings.map(b => <option key={b} value={b}>{b}</option>)}
          </select>
        </div>
        <div className="field" style={{ marginBottom: 0 }}>
          <label>الحالة</label>
          <select value={filter} onChange={e => setFilter(e.target.value)}>
            <option value="all">كل المهام</option>
            <option value="pending">لم تتم بعد</option>
            <option value="done">تمت</option>
            <option value="not_done">لم تتم</option>
            <option value="overdue">المتأخرة (قبل النهارده)</option>
          </select>
        </div>
      </div>

      {filter !== 'overdue' && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
          <span className="badge pending">لم تتم بعد: {counts.pending}</span>
          <span className="badge done">تمت: {counts.done}</span>
          <span className="badge postponed">لم تتم: {counts.not_done}</span>
        </div>
      )}

      {error && <div className="alert alert-bad" style={{ marginBottom: 10 }}>{error}</div>}
      {loading && <div className="muted" style={{ padding: 16 }}>جارِ التحميل...</div>}
      {!loading && !error && groups.length === 0 && (
        <div className="empty-state">مفيش مهام في اليوم ده{filter === 'all' ? '' : ' بالفلتر ده'}.</div>
      )}

      {groups.map(([b, list]) => (
        <details key={b} open={groups.length === 1 || !!building} style={{ marginBottom: 10 }}>
          <summary style={{ cursor: 'pointer', fontWeight: 800, padding: '8px 0' }}>
            مبنى <bdi dir="ltr">{b}</bdi> — {list.length} مهمة ({list.filter(t => t.status === 'done').length} تمت)
          </summary>
          {list.map((t, i) => {
            const it = t.ppm_items || {}
            const prev = list[i - 1]?.ppm_items || {}
            const head = i === 0 || it.system_type !== prev.system_type || it.area !== prev.area
            return (
              <React.Fragment key={t.id}>
                {head && (
                  <div className="muted" style={{ fontWeight: 700, fontSize: 13, margin: '10px 0 6px' }} dir="ltr">
                    {it.system_type}{it.area ? ` — ${it.area}` : ''}
                  </div>
                )}
                <TaskCard task={t} canWork={canWork} onChanged={load} />
              </React.Fragment>
            )
          })}
        </details>
      ))}

      {isAdmin && (
        <div className="card card-pad" style={{ marginTop: 18, display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <div className="field" style={{ marginBottom: 0 }}>
            <label>توليد مهام سنة جديدة</label>
            <input type="number" value={year} onChange={e => setYear(e.target.value)} style={{ width: 110 }} />
          </div>
          <button className="btn btn-amber" disabled={genBusy} onClick={generate}>{genBusy ? '...' : 'توليد المهام'}</button>
        </div>
      )}
    </div>
  )
}
