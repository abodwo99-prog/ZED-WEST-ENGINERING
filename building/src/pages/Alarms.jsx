import React, { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabaseClient'
import { PRIORITIES } from '../lib/bm'

const STATES = { critical: 'حرج دلوقتي', overdue: 'متأخر', soon: 'قرّب ميعاده' }
const STATE_BADGE = { critical: 'postponed', overdue: 'postponed', soon: 'pending' }
const SOURCES = {
  cm: { label: 'الصيانة التصحيحية', to: '/maintenance' },
  ppm: { label: 'الصيانة الدورية', to: '/maintenance' },
  inventory: { label: 'حركة المستهلكات', to: '/inventory' },
  workorder: { label: 'أوامر الشغل', to: '/snaglist' },
  walk: { label: 'المرور اليومي', to: '/monitoring' },
  leak: { label: 'تعويضات التسريبات', to: '/leakages' },
  sr: { label: 'طلبات الخدمة', to: '/service-requests' },
  dlp: { label: 'الضمان والجودة', to: '/dlp-pqa' },
  pay: { label: 'متابعة الدفع', to: '/payments' },
}

function rel(due) {
  if (!due) return ''
  const ms = new Date(due).getTime() - Date.now()
  const a = Math.abs(ms) / 60000
  const t = a >= 2880 ? `${Math.floor(a / 1440)} يوم` : a >= 60 ? `${Math.floor(a / 60)} ساعة` : `${Math.max(1, Math.floor(a))} دقيقة`
  return ms < 0 ? `متأخر ${t}` : `باقي ${t}`
}

export default function Alarms() {
  const [rows, setRows] = useState(null)
  const [err, setErr] = useState('')
  const [src, setSrc] = useState('')
  const [st, setSt] = useState('')
  const [q, setQ] = useState('')

  function load() {
    supabase.rpc('alarms').then(({ data, error }) => { if (error) setErr(error.message); else setRows(data || []) })
  }
  useEffect(() => { load() }, [])

  const count = s => (rows || []).filter(r => r.state === s).length
  const taskCount = s => (rows || []).filter(r => r.state === s && r.source === 'ppm').reduce((a, r) => a + (parseInt(r.title, 10) || 0), 0)
  const shown = useMemo(() => (rows || []).filter(r =>
    (!src || r.source === src) && (!st || r.state === st) &&
    (!q || [r.title, r.detail, r.building].some(x => (x || '').includes(q)))
  ), [rows, src, st, q])
  const order = { critical: 0, overdue: 1, soon: 2 }
  shown.sort((a, b) => order[a.state] - order[b.state] || (a.due ? new Date(a.due) : 0) - (b.due ? new Date(b.due) : 0))

  return (
    <div>
      <div className="page-header"><div><h1>التنبيهات</h1><p>المتأخر والقريب من كل الشاشات في مكان واحد</p></div>
        <button className="btn btn-ghost btn-sm" onClick={load}>تحديث</button></div>
      {err && <div className="alert alert-bad" style={{ marginBottom: 12 }}>{err} — لو الرسالة بتقول إن الدالة مش موجودة شغّل 14-alarms.sql</div>}
      <div className="card card-pad" style={{ marginBottom: 12 }}>
        <div className="muted" style={{ fontSize: 13, marginBottom: 6 }}>
          حرج = طوارئ أو أولوية 1 عدّت الـ SLA. متأخر = عدّى ميعاده. قرّب = آخر 25% من مدة الـ SLA (3 أيام للطويل المدى)، أو مهمة النهارده.
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <span className="badge postponed">حرج: {count('critical')}</span>
          <span className="badge postponed">متأخر: {count('overdue')}{taskCount('overdue') ? ` (منها ${taskCount('overdue')} مهمة دورية)` : ''}</span>
          <span className="badge pending">قرّب: {count('soon')}</span>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
        <button className={'btn btn-sm ' + (!src ? 'btn-primary' : 'btn-ghost')} onClick={() => setSrc('')}>الكل</button>
        {Object.entries(SOURCES).map(([k, v]) => <button key={k} className={'btn btn-sm ' + (src === k ? 'btn-primary' : 'btn-ghost')} onClick={() => setSrc(k)}>{v.label}</button>)}
        <select value={st} onChange={e => setSt(e.target.value)} style={{ width: 150 }}>
          <option value="">كل الحالات</option>{Object.entries(STATES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="بحث" style={{ maxWidth: 200 }} />
      </div>
      {rows && shown.length === 0 && <div className="card card-pad muted">مفيش تنبيهات 👌</div>}
      {shown.map(r => (
        <Link key={r.source + r.ref_id} to={SOURCES[r.source].to} className="card card-pad" style={{ marginBottom: 8, display: 'block', textDecoration: 'none', color: 'inherit' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <div style={{ fontWeight: 800 }}>{r.title}</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {r.priority && PRIORITIES[r.priority] && <span className="badge pending">{PRIORITIES[r.priority].short}</span>}
              <span className={'badge ' + STATE_BADGE[r.state]}>{STATES[r.state]}</span>
            </div>
          </div>
          <div className="muted" style={{ fontSize: 13, marginTop: 4 }}>
            {SOURCES[r.source].label}{r.building ? ` — مبنى ${r.building}` : ''}{r.detail ? ` — ${r.detail}` : ''}{r.source === 'cm' && r.due ? ` — ${rel(r.due)}` : ''}
          </div>
        </Link>
      ))}
    </div>
  )
}
