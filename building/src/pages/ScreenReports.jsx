import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import { DISPATCH } from '../lib/roles'
import { cairoToday } from '../lib/bm'

// تقارير الشاشات: كارت لكل شاشة بأهم أرقامها الحية، وزرار يفتح الشاشة
const n = v => (v == null ? '—' : Number(v).toLocaleString('en-US'))

export default function ScreenReports() {
  const { role } = useAuth()
  const [b, setB] = useState(null)
  const [cases, setCases] = useState([])
  const [walks, setWalks] = useState(null)
  const [err, setErr] = useState('')
  const [at, setAt] = useState(null)

  async function load() {
    setErr('')
    const [mb, cs, wk] = await Promise.all([
      supabase.rpc('morning_brief'),
      supabase.from('fm_cases').select('kind, status').limit(5000),
      supabase.from('walk_rounds').select('id', { count: 'exact', head: true }).eq('walk_date', cairoToday()),
    ])
    if (mb.error) { setErr(mb.error.message); return }
    setB(mb.data); setCases(cs.data || []); setWalks(wk.count ?? 0); setAt(new Date())
  }
  useEffect(() => { load() }, [])

  if (err) return <div className="card card-pad" style={{ color: 'var(--danger, #e5484d)' }}>{'خطأ: ' + err}</div>
  if (!b) return <div className="card card-pad muted">بيحمّل...</div>

  const CLOSED = ['done', 'verified', 'closed']
  const k = kind => {
    const r = cases.filter(c => c.kind === kind)
    return { open: r.filter(c => !CLOSED.includes(c.status)).length, done: r.filter(c => CLOSED.includes(c.status)).length, verify: r.filter(c => c.status === 'done').length }
  }
  const sr = k('sr'), lk = k('leak'), dl = k('dlp'), pq = k('pqa')
  const pt = b.ppm_today || {}
  const cards = [
    { title: 'الصيانة الدورية (PPM)', to: '/maintenance', rows: [['مهام النهارده', n(pt.total)], ['اتنفذ منها', n(pt.done)], ['متأخرة', n(b.ppm_late), b.ppm_late > 0]] },
    { title: 'الصيانة التصحيحية (CM)', to: '/maintenance', rows: [['مفتوحة', n(b.cm_open)], ['متأخرة', n(b.cm_late), b.cm_late > 0], ['ميعادها النهارده', n(b.cm_due_today)]] },
    { title: 'طلبات الخدمة', to: '/service-requests', rows: [['شغالة', n(sr.open)], ['محتاجة تحقق', n(sr.verify)], ['خلصانة', n(sr.done)]] },
    { title: 'التسريبات', to: '/leakages', rows: [['شغالة', n(lk.open)], ['خلصانة', n(lk.done)]] },
    { title: 'DLP و PQA', to: '/dlp-pqa', rows: [['DLP شغالة', n(dl.open)], ['PQA شغالة', n(pq.open)], ['خلصانة', n(dl.done + pq.done)]] },
    { title: 'أوامر المقاولين', to: '/snaglist', rows: [['أوامر مفتوحة', n(b.wo_open)], ['من غير تحديث النهارده', n(b.wo_no_update), b.wo_no_update > 0]] },
    { title: 'المرور اليومي', to: '/monitoring', rows: [['جولات النهارده', n(walks)], ['جولات امبارح', n(b.yesterday?.walks)]] },
    { title: 'حركة المستهلكات', to: '/inventory', rows: [['أصناف ناقصة', n(b.inv_low), b.inv_low > 0]] },
    ...(DISPATCH.includes(role) ? [{ title: 'متابعة الدفع', to: '/payments', rows: [['طلبات متأخرة في مرحلتها', n(b.pay_late), b.pay_late > 0]] }] : []),
  ]
  return (
    <div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10, flexWrap: 'wrap' }}>
        <span className="muted" style={{ fontSize: 13 }}>{`أرقام حية — آخر تحديث ${at ? at.toLocaleTimeString('en-GB').slice(0, 5) : ''}`}</span>
        <button type="button" className="btn btn-ghost btn-sm" onClick={load}>تحديث</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => window.print()}>طباعة</button>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(260px,1fr))', gap: 10 }}>
        {cards.map(c => (
          <div key={c.title} className="card card-pad">
            <div style={{ fontWeight: 800, marginBottom: 8 }}>{c.title}</div>
            {c.rows.map(([l, v, bad]) => (
              <div key={l} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, padding: '3px 0' }}>
                <span className="muted">{l}</span><b style={bad ? { color: 'var(--danger, #e5484d)' } : undefined}>{v}</b>
              </div>
            ))}
            <Link className="btn btn-ghost btn-sm" to={c.to} style={{ marginTop: 8, display: 'inline-block' }}>فتح الشاشة</Link>
          </div>
        ))}
      </div>
    </div>
  )
}
