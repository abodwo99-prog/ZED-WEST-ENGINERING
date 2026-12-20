import React, { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import { ROLE_LABEL } from '../lib/roles'
import { TOUR, GOALS, ROLE_INFO, FAQ } from '../lib/startContent'
import ScreenShell from './ScreenShell'

const KEY = 'bm_tour_done'
const readDone = () => { try { return JSON.parse(localStorage.getItem(KEY) || '[]') } catch { return [] } }
const saveDone = d => { try { localStorage.setItem(KEY, JSON.stringify(d)) } catch { /* ignore */ } }
const mine = (role, roles) => !roles || roles.includes(role)

function Ring({ pct }) {
  const r = 30, c = 2 * Math.PI * r
  return (
    <svg width="76" height="76" viewBox="0 0 76 76" aria-hidden="true">
      <circle cx="38" cy="38" r={r} fill="none" stroke="rgba(255,255,255,.15)" strokeWidth="7" />
      <circle cx="38" cy="38" r={r} fill="none" stroke="var(--accent, #f08a3c)" strokeWidth="7" strokeLinecap="round"
        strokeDasharray={`${(pct / 100) * c} ${c}`} transform="rotate(-90 38 38)" style={{ transition: 'stroke-dasharray .5s' }} />
      <text x="38" y="43" textAnchor="middle" fontSize="16" fontWeight="800" fill="currentColor">{pct}%</text>
    </svg>
  )
}

function Hero({ steps, done }) {
  const { role, profile } = useAuth()
  const [b, setB] = useState(null)
  useEffect(() => { supabase.rpc('morning_brief').then(({ data }) => { if (data) setB(data) }) }, [])
  const info = ROLE_INFO.find(r => r.key === role)
  const pct = steps.length ? Math.round((steps.filter(s => done.includes(s.key)).length / steps.length) * 100) : 0
  const tiles = b ? [
    ['PPM النهارده', `${b.ppm_today.done}/${b.ppm_today.total}`, '/maintenance'],
    ['CM متأخر', b.cm_late, '/maintenance', b.cm_late > 0],
    ['حالات ميعادها عدّى', b.cases_due, '/service-requests', b.cases_due > 0],
    ['محتاجة تحقق', b.cases_to_verify, '/service-requests'],
  ] : []
  return (
    <div className="card card-pad" style={{ marginBottom: 14, display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
      <Ring pct={pct} />
      <div style={{ flex: 1, minWidth: 220 }}>
        <div style={{ fontWeight: 800, fontSize: 18 }}>{profile?.full_name ? `أهلاً ${profile.full_name}` : 'أهلاً بيك'}</div>
        <div className="muted" style={{ fontSize: 13 }}>دورك الحالي: <b>{ROLE_LABEL[role] || role}</b>{info ? ` — ${info.desc}` : ''}</div>
      </div>
      {tiles.length > 0 && (
        <div style={{ width: '100%' }}>
          <div className="muted" style={{ fontSize: 12, marginBottom: 6 }}>النهارده في لمحة</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(130px,1fr))', gap: 8 }}>
            {tiles.map(([l, v, to, bad]) => (
              <Link key={l} to={to} style={{ textDecoration: 'none', color: 'inherit' }}>
                <div className="card card-pad" style={{ textAlign: 'center', outline: bad ? '1px solid rgba(229,72,77,.6)' : 'none' }}>
                  <div style={{ fontSize: 22, fontWeight: 800 }}>{v}</div><div className="muted" style={{ fontSize: 12 }}>{l}</div></div>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function Tour({ steps, done, setDone }) {
  const firstOpen = Math.max(0, steps.findIndex(s => !done.includes(s.key)))
  const [i, setI] = useState(firstOpen)
  const s = steps[i]
  if (!s) return null
  const finished = done.length >= steps.length && steps.every(x => done.includes(x.key))
  const mark = () => { const d = done.includes(s.key) ? done : [...done, s.key]; setDone(d); saveDone(d); if (i < steps.length - 1) setI(i + 1) }
  return (
    <div>
      {finished && <div className="card card-pad" style={{ marginBottom: 10 }}>🎉 خلّصت الجولة <button className="btn btn-ghost btn-sm" onClick={() => { setDone([]); saveDone([]); setI(0) }}>أعد الجولة من الأول</button></div>}
      <div style={{ display: 'flex', gap: 4, marginBottom: 12, overflowX: 'auto' }}>
        {steps.map((x, k) => (
          <button key={x.key} onClick={() => setI(k)} title={x.title}
            style={{ minWidth: 28, height: 28, borderRadius: 14, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 700,
              background: k === i ? 'var(--accent, #f08a3c)' : done.includes(x.key) ? 'rgba(80,200,120,.45)' : 'rgba(255,255,255,.12)', color: k === i ? '#111' : 'inherit' }}>
            {done.includes(x.key) ? '✓' : k + 1}</button>
        ))}
      </div>
      <div className="card card-pad" key={s.key} style={{ animation: 'fadeIn .25s' }}>
        <div className="muted" style={{ fontSize: 12 }}>{i + 1} / {steps.length}</div>
        <div style={{ fontSize: 20, fontWeight: 800, margin: '4px 0 10px' }}>{s.title}</div>
        <div className="muted" style={{ fontSize: 12 }}>إيه ده؟</div>
        <div style={{ marginBottom: 10 }}>{s.what}</div>
        <div className="muted" style={{ fontSize: 12 }}>إزاي أستخدمه؟</div>
        <ol style={{ margin: '4px 0 10px', paddingInlineStart: 22 }}>{s.how.map(h => <li key={h} style={{ marginBottom: 4 }}>{h}</li>)}</ol>
        <div style={{ background: 'rgba(240,138,60,.12)', borderRadius: 8, padding: '8px 10px', fontSize: 13, marginBottom: 12 }}><b>نصيحة: </b>{s.tip}</div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Link className="btn btn-ghost btn-sm" to={s.to}>افتح الشاشة</Link>
          <button className="btn btn-ghost btn-sm" disabled={i === 0} onClick={() => setI(i - 1)}>السابق</button>
          <button className="btn btn-primary btn-sm" onClick={mark}>{i < steps.length - 1 ? 'فهمت، الخطوة اللي بعدها' : 'خلّصت الجولة'}</button>
        </div>
      </div>
    </div>
  )
}

function Goals({ role }) {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState('')
  const list = useMemo(() => GOALS.filter(g => (g.to !== '/payments' || ['admin', 'fm_admin', 'fm_dispatcher'].includes(role)) && (!q || g.goal.includes(q) || g.steps.some(x => x.includes(q)))), [q, role])
  return (
    <div>
      <input value={q} onChange={e => setQ(e.target.value)} placeholder="اكتب اللي عايز تعمله..." style={{ marginBottom: 10 }} />
      {list.length === 0 && <div className="card card-pad muted">مفيش نتيجة. جرّب كلمة تانية.</div>}
      {list.map(g => (
        <div key={g.goal} className="card card-pad" style={{ marginBottom: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', cursor: 'pointer', fontWeight: 700 }} onClick={() => setOpen(open === g.goal ? '' : g.goal)}>
            <span>{g.goal}</span><span>{open === g.goal ? '▲' : '▼'}</span></div>
          {open === g.goal && (
            <div style={{ marginTop: 8 }}>
              <ol style={{ paddingInlineStart: 22, margin: '0 0 8px' }}>{g.steps.map(x => <li key={x} style={{ marginBottom: 3 }}>{x}</li>)}</ol>
              <Link className="btn btn-primary btn-sm" to={g.to}>افتح الشاشة</Link>
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

function Screens({ steps }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(240px,1fr))', gap: 10 }}>
      {steps.map(s => (
        <Link key={s.key} to={s.to} className="card card-pad" style={{ textDecoration: 'none', color: 'inherit' }}>
          <div style={{ fontWeight: 800, marginBottom: 4 }}>{s.title}</div>
          <div className="muted" style={{ fontSize: 13 }}>{s.what}</div>
        </Link>
      ))}
    </div>
  )
}

function Roles({ role }) {
  return (
    <div>
      {ROLE_INFO.map(r => (
        <div key={r.key} className="card card-pad" style={{ marginBottom: 8, outline: r.key === role ? '2px solid var(--accent, #f08a3c)' : 'none' }}>
          <b>{r.label}</b>{r.key === role && <span className="badge done" style={{ marginInlineStart: 8 }}>دورك</span>}
          <div className="muted" style={{ fontSize: 13, marginTop: 4 }}>{r.desc}</div>
        </div>
      ))}
    </div>
  )
}

function Faq() {
  const [open, setOpen] = useState('')
  return (
    <div>
      {FAQ.map(f => (
        <div key={f.q} className="card card-pad" style={{ marginBottom: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', cursor: 'pointer', fontWeight: 700 }} onClick={() => setOpen(open === f.q ? '' : f.q)}>
            <span>{f.q}</span><span>{open === f.q ? '▲' : '▼'}</span></div>
          {open === f.q && <div style={{ marginTop: 8 }}>{f.a}</div>}
        </div>
      ))}
    </div>
  )
}

export default function Start() {
  const { role } = useAuth()
  const steps = useMemo(() => TOUR.filter(s => mine(role, s.roles)), [role])
  const [done, setDone] = useState(readDone())
  return (
    <div>
      <Hero steps={steps} done={done} />
      <ScreenShell title="ابدأ من هنا" subtitle="دليل الاستخدام خطوة بخطوة"
        tabs={[
          { key: 'tour', label: 'جولة أول مرة', render: () => <Tour steps={steps} done={done} setDone={setDone} /> },
          { key: 'goals', label: 'عايز أعمل إيه؟', render: () => <Goals role={role} /> },
          { key: 'screens', label: 'الشاشات', render: () => <Screens steps={steps} /> },
          { key: 'roles', label: 'الأدوار', render: () => <Roles role={role} /> },
          { key: 'faq', label: 'أسئلة شائعة', render: () => <Faq /> },
        ]} />
    </div>
  )
}
