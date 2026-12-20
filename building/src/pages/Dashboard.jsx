import React, { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabaseClient'
import Icon from '../components/icons'
import { useAuth } from '../context/AuthContext'
import { DISPATCH } from '../lib/roles'

// ألوان الشارتات (من لوحة الألوان المعتمدة، خطوة للفاتح وخطوة للغامق)
const VIZ_CSS = `
.viz{--v-done:#7cc4e8;--v-pending:rgba(var(--fg),.30);--v-bad:#f58a4b;--v-bar:#7cc4e8;--v-dim:rgba(var(--fg),.62);--v-track:rgba(var(--fg),.12);--v-gap:var(--bg-1,#1a1a1a)}
html[data-theme="light"] .viz{--v-done:#2a86b8;--v-pending:rgba(var(--fg),.26);--v-bad:#e5703a;--v-bar:#2a86b8;--v-gap:var(--bg-1,#f4ede2)}
.viz-rings{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:12px;margin-bottom:18px}
.viz-ring{display:flex;flex-direction:column;align-items:center;gap:8px;padding:16px 8px 12px;border-radius:16px;border:1px solid rgba(var(--fg),.14);background:rgba(var(--fg),.05);text-decoration:none;color:inherit;transition:.15s}
.viz-ring:hover{border-color:var(--accent);transform:translateY(-2px)}
.viz-ring svg{display:block}
.viz-ring .t{font-size:12.5px;color:var(--v-dim);font-weight:700;text-align:center}
.viz-chip{font-size:11px;font-weight:800;padding:3px 10px;border-radius:99px;border:1px solid rgba(var(--fg),.2);color:var(--v-dim)}
.viz-chip.ok{color:var(--v-done);border-color:var(--v-done)}
.viz-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(340px,1fr));gap:14px;margin-bottom:14px}
.viz-card{border-radius:16px;border:1px solid rgba(var(--fg),.14);background:rgba(var(--fg),.05);padding:16px}
.viz-card h3{margin:0 0 2px;font-size:15px}
.viz-card .sub{font-size:12px;color:var(--v-dim);margin-bottom:12px}
.viz-legend{display:flex;gap:14px;flex-wrap:wrap;font-size:12px;color:var(--v-dim);margin-bottom:10px}
.viz-legend i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-inline-end:5px;vertical-align:-1px}
.viz-cols{display:flex;align-items:flex-end;gap:4px;height:170px;border-bottom:1px solid var(--v-track);position:relative}
.viz-col{flex:1;display:flex;flex-direction:column-reverse;gap:2px;height:100%;justify-content:flex-start;position:relative;min-width:0}
.viz-col.today::after{content:'';position:absolute;inset:-4px -2px 0;border:1px dashed rgba(var(--fg),.35);border-radius:6px;pointer-events:none}
.viz-seg{width:100%;border-radius:4px 4px 0 0}
.viz-xl{display:flex;gap:4px;margin-top:4px}
.viz-xl span{flex:1;text-align:center;font-size:10.5px;color:var(--v-dim)}
.viz-hbar{display:grid;grid-template-columns:96px 1fr 112px;align-items:center;gap:8px;padding:4px 0;font-size:12.5px}
.viz-hbar .k{color:inherit;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.viz-hbar .tr{height:10px;background:var(--v-track);border-radius:99px;overflow:hidden;display:flex}
.viz-hbar .v{color:var(--v-dim);text-align:end;font-size:12px;white-space:nowrap}
.viz-wide{grid-column:1/-1}
.viz-cols2{columns:2 340px;column-gap:28px}.viz-cols2 .viz-hbar{break-inside:avoid}
.viz-tip{position:fixed;z-index:300;pointer-events:none;background:#101214;color:#fff;font-size:12px;padding:7px 10px;border-radius:8px;box-shadow:0 6px 20px rgba(0,0,0,.35);line-height:1.7}
.viz-empty{border:1px dashed rgba(var(--fg),.22);border-radius:12px;padding:26px 12px;text-align:center;color:var(--v-dim);font-size:13px}
.viz-scroll{max-height:380px;overflow:auto;padding-inline-end:4px}
`

const SCREENS = [
  { key: 'ppm', to: '/maintenance', title: 'الصيانة الدورية', icon: 'orders' },
  { key: 'cm', to: '/maintenance', title: 'الصيانة التصحيحية', icon: 'orders' },
  { key: 'snag', to: '/snaglist', title: 'قائمة العيوب', icon: 'log' },
  { key: 'leak', to: '/leakages', title: 'تعويضات التسريبات', icon: 'capacity' },
  { key: 'pay', to: '/payments', title: 'متابعة الدفع', icon: 'accounts' },
  { key: 'dlp', to: '/dlp-pqa', title: 'الضمان والجودة', icon: 'specialties' },
  { key: 'sr', to: '/service-requests', title: 'طلبات الخدمة', icon: 'bell' },
]

function Ring({ done, total }) {
  const r = 34, c = 2 * Math.PI * r
  const pct = total ? done / total : 0
  return (
    <svg width="92" height="92" viewBox="0 0 92 92" role="img" aria-label={`${done} من ${total}`}>
      <circle cx="46" cy="46" r={r} fill="none" stroke="var(--v-track)" strokeWidth="7" />
      {total > 0 && pct > 0 && (
        <circle cx="46" cy="46" r={r} fill="none" stroke="var(--v-done)" strokeWidth="7" strokeLinecap="round"
          strokeDasharray={`${pct * c} ${c}`} transform="rotate(-90 46 46)" />
      )}
      <text x="46" y="51" textAnchor="middle" fontSize="16" fontWeight="800" fill="currentColor" direction="ltr">{done}/{total}</text>
    </svg>
  )
}

const dayLabel = d => { const x = new Date(d + 'T12:00:00'); return `${x.getDate()}/${x.getMonth() + 1}` }
const pctOf = (a, b) => (b ? Math.round((a / b) * 100) : 0)

export default function Dashboard() {
  const { role } = useAuth()
  const screens = SCREENS.filter(x => x.key !== 'pay' || DISPATCH.includes(role))
  const [s, setS] = useState(null)
  const [err, setErr] = useState('')
  const [tip, setTip] = useState(null)
  const [cm, setCm] = useState(null)
  const [al, setAl] = useState(null)
  const [cs, setCs] = useState({})
  const [py, setPy] = useState(null)
  const [wo, setWo] = useState(null)

  useEffect(() => {
    supabase.rpc('ppm_dashboard').then(({ data, error }) => {
      if (error) setErr(error.message); else setS(data)
    })
    supabase.rpc('alarms').then(({ data }) => { if (data) setAl(data) })
    supabase.rpc('take_snapshot').then(() => {})
    supabase.rpc('cases_stats').then(({ data }) => { if (data) setCs(data) })
    supabase.rpc('pay_stats').then(({ data }) => { if (data) setPy(data) })
    supabase.from('work_orders').select('status').then(({ data }) => { if (data) setWo({ total: data.length, closed: data.filter(r => r.status === 'closed').length }) })
    supabase.rpc('cm_stats').then(({ data }) => { if (data) setCm(data) })
  }, [])

  const showTip = (e, lines) => setTip({ x: e.clientX, y: e.clientY, lines })
  const tipProps = lines => ({ onMouseMove: e => showTip(e, lines), onMouseLeave: () => setTip(null) })

  const today = s?.today_counts || { done: 0, not_done: 0, pending: 0 }
  const todayTotal = today.done + today.not_done + today.pending
  const mo = s?.month || { done: 0, not_done: 0, pending: 0 }
  const moTotal = mo.done + mo.not_done + mo.pending
  const days = s?.days || []
  const maxDay = useMemo(() => Math.max(1, ...days.map(d => d.done + d.not_done + d.pending)), [days])
  const buildings = useMemo(() => (s?.buildings || []).slice().sort((a, b) => pctOf(a.done, a.total) - pctOf(b.done, b.total) || b.total - a.total), [s])
  const systems = s?.systems || []

  return (
    <div className="viz">
      <style>{VIZ_CSS}</style>
      <div className="page-header">
        <div>
          <h1>لوحة التحكم</h1>
          <p>Building &amp; Public Maintenance</p>
        </div>
      </div>

      {err && <div className="alert alert-bad" style={{ marginBottom: 12 }}>{err} — لو الرسالة بتقول إن الدالة مش موجودة شغّل 06-dashboard-stats.sql</div>}

      {al && al.length > 0 && (
        <Link to="/alarms" className="card card-pad" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12, textDecoration: 'none', color: 'inherit' }}>
          <b>التنبيهات</b>
          <span className="badge postponed">حرج: {al.filter(a => a.state === 'critical').length}</span>
          <span className="badge postponed">متأخر: {al.filter(a => a.state === 'overdue').length}</span>
          <span className="badge pending">قرّب: {al.filter(a => a.state === 'soon').length}</span>
        </Link>
      )}

      {/* حلقات اليوم لكل شاشة */}
      <div className="viz-rings">
        {screens.map(sc => {
          const isCm = sc.key === 'cm'
          const agg = {
            cm: cm && { done: cm.closed, total: cm.total },
            snag: wo && { done: wo.closed, total: wo.total },
            leak: cs.leak && { done: cs.leak.closed, total: cs.leak.total },
            sr: cs.sr && { done: cs.sr.closed, total: cs.sr.total },
            dlp: (cs.dlp || cs.pqa) && { done: (cs.dlp?.closed || 0) + (cs.pqa?.closed || 0), total: (cs.dlp?.total || 0) + (cs.pqa?.total || 0) },
            pay: py && { done: py.paid, total: py.total },
          }[sc.key]
          const done = sc.key === 'ppm' ? today.done : agg ? agg.done : 0
          const total = sc.key === 'ppm' ? todayTotal : agg ? agg.total : 0
          const pct = pctOf(done, total)
          return (
            <Link key={sc.key} to={sc.to} className="viz-ring">
              <Ring done={done} total={total} />
              <div className="t"><Icon name={sc.icon} size={14} /> {sc.title}{sc.key === 'ppm' ? ' اليوم' : ''}</div>
              {isCm && cm && cm.overdue > 0 ? <span className="viz-chip">{cm.overdue} متأخرة</span> : total ? <span className={'viz-chip' + (pct === 100 ? ' ok' : '')}>{pct}% منجز</span> : <span className="viz-chip">لا يوجد</span>}
            </Link>
          )
        })}
      </div>

      {/* الصيانة الدورية */}
      <div className="viz-grid">
        <div className="viz-card">
          <h3>الصيانة الدورية — آخر 14 يوم والـ 7 أيام الجاية</h3>
          <div className="sub">عدد المهام في اليوم حسب الحالة (الخط المنقّط = النهارده)</div>
          <div className="viz-legend">
            <span><i style={{ background: 'var(--v-done)' }} />تمت</span>
            <span><i style={{ background: 'var(--v-bad)' }} />لم تتم</span>
            <span><i style={{ background: 'var(--v-pending)' }} />لم تتم بعد</span>
          </div>
          {days.length === 0 ? <div className="viz-empty">لسه مفيش مهام متولدة.</div> : (
            <>
              <div className="viz-cols">
                {days.map(d => {
                  const tot = d.done + d.not_done + d.pending
                  const h = v => `${(v / maxDay) * 100}%`
                  const lines = [dayLabel(d.d), `تمت: ${d.done}`, `لم تتم: ${d.not_done}`, `لم تتم بعد: ${d.pending}`]
                  return (
                    <div key={d.d} className={'viz-col' + (d.d === s.today ? ' today' : '')} {...tipProps(lines)} title={`${dayLabel(d.d)} — ${tot}`}>
                      {d.done > 0 && <div className="viz-seg" style={{ height: h(d.done), background: 'var(--v-done)' }} />}
                      {d.not_done > 0 && <div className="viz-seg" style={{ height: h(d.not_done), background: 'var(--v-bad)' }} />}
                      {d.pending > 0 && <div className="viz-seg" style={{ height: h(d.pending), background: 'var(--v-pending)' }} />}
                    </div>
                  )
                })}
              </div>
              <div className="viz-xl">{days.map(d => <span key={d.d}>{dayLabel(d.d).split('/')[0]}</span>)}</div>
            </>
          )}
        </div>

        <div className="viz-card">
          <h3>الصيانة الدورية — الشهر ده</h3>
          <div className="sub">{moTotal} مهمة، تمت منها {pctOf(mo.done, moTotal)}%{s?.overdue ? ` — متأخرة: ${s.overdue}` : ''}</div>
          {moTotal === 0 ? <div className="viz-empty">مفيش مهام في الشهر ده.</div> : (
            <>
              <div className="viz-legend">
                <span><i style={{ background: 'var(--v-done)' }} />تمت {mo.done}</span>
                <span><i style={{ background: 'var(--v-bad)' }} />لم تتم {mo.not_done}</span>
                <span><i style={{ background: 'var(--v-pending)' }} />لم تتم بعد {mo.pending}</span>
              </div>
              <div className="viz-hbar" style={{ gridTemplateColumns: '1fr' }}>
                <div className="tr" style={{ height: 16 }} {...tipProps([`تمت: ${mo.done}`, `لم تتم: ${mo.not_done}`, `لم تتم بعد: ${mo.pending}`])}>
                  <div style={{ width: `${(mo.done / moTotal) * 100}%`, background: 'var(--v-done)' }} />
                  <div style={{ width: `${(mo.not_done / moTotal) * 100}%`, background: 'var(--v-bad)', marginInlineStart: 2 }} />
                  <div style={{ width: `${(mo.pending / moTotal) * 100}%`, background: 'var(--v-pending)', marginInlineStart: 2 }} />
                </div>
              </div>
              <div className="sub" style={{ marginTop: 14 }}>حسب نوع النظام (نسبة الإنجاز)</div>
              <div className="viz-scroll">
                {systems.map(x => (
                  <div key={x.k} className="viz-hbar" {...tipProps([x.k, `تمت: ${x.done} من ${x.total}`, `لم تتم: ${x.not_done}`])}>
                    <div className="k" dir="ltr" style={{ textAlign: 'start' }}>{x.k}</div>
                    <div className="tr"><div style={{ width: `${pctOf(x.done, x.total)}%`, background: 'var(--v-bar)' }} /></div>
                    <div className="v">{pctOf(x.done, x.total)}% · {x.total}</div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        <div className="viz-card viz-wide">
          <h3>الصيانة الدورية — نسبة الإنجاز لكل مبنى (الشهر ده)</h3>
          <div className="sub">الأقل إنجازاً في الأول</div>
          {buildings.length === 0 ? <div className="viz-empty">مفيش مهام في الشهر ده.</div> : (
            <div className="viz-cols2">
              {buildings.map(b => (
                <div key={b.k} className="viz-hbar" {...tipProps([`مبنى ${b.k}`, `تمت: ${b.done} من ${b.total}`, `لم تتم: ${b.not_done}`])}>
                  <div className="k" dir="ltr" style={{ textAlign: 'start' }}>{b.k}</div>
                  <div className="tr"><div style={{ width: `${pctOf(b.done, b.total)}%`, background: 'var(--v-bar)' }} /></div>
                  <div className="v">{pctOf(b.done, b.total)}% · {b.done}/{b.total}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* باقي الشاشات: لسه من غير بيانات */}
      <div className="viz-grid">
        {screens.filter(x => x.key !== 'ppm').map(sc => (
          <Link key={sc.key} to={sc.to} className="viz-card" style={{ textDecoration: 'none', color: 'inherit' }}>
            <h3>{sc.title}</h3>
            <div className="sub">الشارت هيظهر أول ما الشاشة تبدأ تسجّل بيانات</div>
            <div className="viz-empty">لسه مفيش بيانات</div>
          </Link>
        ))}
      </div>

      {tip && (
        <div className="viz-tip" style={{ left: Math.min(tip.x + 14, window.innerWidth - 170), top: tip.y + 14 }}>
          {tip.lines.map((l, i) => <div key={i} style={i === 0 ? { fontWeight: 800 } : null}>{l}</div>)}
        </div>
      )}
    </div>
  )
}
