import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabaseClient'

function useRpc(name) {
  const [d, setD] = useState(null)
  const [err, setErr] = useState('')
  useEffect(() => { supabase.rpc(name).then(({ data, error }) => { if (error) setErr(error.message); else setD(data) }) }, [name])
  return [d, err]
}
const Wait = ({ err }) => err
  ? <div className="card card-pad" style={{ color: 'var(--danger, #e5484d)' }}>{'خطأ: ' + err + ' — اتأكد إنك شغلت 23-command-center.sql'}</div>
  : <div className="card card-pad muted">بيحمّل...</div>
const pct = (a, b) => (b ? Math.round((a / b) * 100) + '%' : '—')

function Tile({ label, value, to, bad }) {
  const inner = (
    <div className="card card-pad" style={{ textAlign: 'center', outline: bad ? '1px solid rgba(229,72,77,.6)' : 'none' }}>
      <div style={{ fontSize: 26, fontWeight: 800 }}>{value}</div>
      <div className="muted" style={{ fontSize: 12 }}>{label}</div>
    </div>
  )
  return to ? <Link to={to} style={{ textDecoration: 'none', color: 'inherit' }}>{inner}</Link> : inner
}
const Grid = ({ children, min = 150 }) => <div style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fit,minmax(${min}px,1fr))`, gap: 10, marginBottom: 12 }}>{children}</div>
const H = ({ children }) => <div style={{ fontWeight: 800, margin: '14px 0 8px' }}>{children}</div>

export function MorningBrief() {
  const [b, err] = useRpc('morning_brief')
  if (!b) return <Wait err={err} />
  const a = b.attendance
  return (
    <div>
      <H>{`ملخص النهارده — ${b.date}`}</H>
      <Grid>
        <Tile label="PPM النهارده (تم / الكل)" value={`${b.ppm_today.done}/${b.ppm_today.total}`} to="/maintenance" />
        <Tile label="PPM متأخر" value={b.ppm_late} bad={b.ppm_late > 0} to="/maintenance" />
        <Tile label="CM مفتوح" value={b.cm_open} to="/maintenance" />
        <Tile label="CM متأخر" value={b.cm_late} bad={b.cm_late > 0} to="/maintenance" />
        <Tile label="CM ميعاده النهارده" value={b.cm_due_today} to="/maintenance" />
        <Tile label="حالات ميعادها جه" value={b.cases_due} bad={b.cases_due > 0} to="/service-requests" />
        <Tile label="حالات محتاجة تحقق" value={b.cases_to_verify} to="/service-requests" />
        <Tile label="أوامر مقاولين مفتوحة" value={b.wo_open} to="/snaglist" />
        <Tile label="أوامر من غير متابعة النهارده" value={b.wo_no_update} bad={b.wo_no_update > 0} to="/snaglist" />
        <Tile label="مدفوعات متأخرة" value={b.pay_late} bad={b.pay_late > 0} to="/payments" />
        <Tile label="مخزون تحت الحد" value={b.inv_low} bad={b.inv_low > 0} to="/inventory" />
      </Grid>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))', gap: 10 }}>
        <div className="card card-pad">
          <b>الحضور النهارده</b>
          <div style={{ fontSize: 13, marginTop: 6 }}>{`موجود ${a.present} — غايب ${a.absent} — إجازة ${a.leave} — لسه ما اتسجلش ${Math.max(0, a.unmarked)}`}</div>
        </div>
        <div className="card card-pad">
          <b>الدوران الأسبوع ده</b>
          {b.rotation.length === 0 && <div className="muted" style={{ fontSize: 13 }}>مفيش دوران متسجل</div>}
          {b.rotation.map(r => <div key={r.name} style={{ fontSize: 13 }}>{`${r.name} ← مبنى ${r.building}`}</div>)}
        </div>
        <div className="card card-pad">
          <b>إمبارح</b>
          <div style={{ fontSize: 13, marginTop: 6 }}>{`CM اتقفل ${b.yesterday.cm_closed} — PPM اتنفذ ${b.yesterday.ppm_done} — جولات مرور ${b.yesterday.walks}`}</div>
        </div>
      </div>
    </div>
  )
}

const SRC = { cm: 'شغلانات CM', case: 'الحالات', wo: 'أوامر المقاولين', pay: 'المدفوعات' }
const BUCKETS = [['d0', 'أقل من 3 أيام'], ['d3', '3 – 7 أيام'], ['d8', '8 – 14 يوم'], ['d15', '15 – 30 يوم'], ['d30', 'أكتر من 30 يوم']]
export function Aging() {
  const [a, err] = useRpc('aging')
  if (!a) return <Wait err={err} />
  const get = (src, b) => a.buckets.find(x => x.src === src && x.bucket === b)?.n || 0
  return (
    <div>
      <div className="card card-pad" style={{ overflow: 'auto' }}>
        <b>عمر الشغل المفتوح</b>
        <table style={{ width: '100%', fontSize: 13, textAlign: 'center', marginTop: 8 }}>
          <thead><tr><th />{BUCKETS.map(([k, l]) => <th key={k}>{l}</th>)}</tr></thead>
          <tbody>
            {Object.keys(SRC).map(s => (
              <tr key={s}><td style={{ textAlign: 'start' }}>{SRC[s]}</td>
                {BUCKETS.map(([k]) => { const n = get(s, k); return <td key={k} style={{ fontWeight: n && (k === 'd15' || k === 'd30') ? 800 : 400, color: n && k === 'd30' ? '#e5484d' : undefined }}>{n}</td> })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <H>أقدم الشغل المفتوح</H>
      {a.oldest.length === 0 && <div className="card card-pad muted">مفيش شغل مفتوح</div>}
      {a.oldest.map((o, i) => <div key={i} className="card card-pad" style={{ marginBottom: 6, fontSize: 13 }}>{`${o.label} — من ${o.age} يوم`}</div>)}
    </div>
  )
}

export function Engineer360() {
  const [rows, err] = useRpc('engineer_360')
  const [sel, setSel] = useState(null)
  if (!rows) return <Wait err={err} />
  const p = rows.find(r => r.id === sel)
  return (
    <div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        {rows.map(r => <button key={r.id} type="button" className={'btn btn-sm ' + (sel === r.id ? 'btn-primary' : 'btn-ghost')} onClick={() => setSel(sel === r.id ? null : r.id)}>{r.name}</button>)}
      </div>
      {!p && <div className="card card-pad muted">اضغط على اسم عشان تشوف ملفه كامل</div>}
      {p && (
        <div>
          <H>{`${p.name}${p.building_now ? ` — الأسبوع ده على مبنى ${p.building_now}` : ''}`}</H>
          <Grid>
            <Tile label="CM مفتوح عليه" value={p.cm_open} />
            <Tile label="CM متأخر" value={p.cm_late} bad={p.cm_late > 0} />
            <Tile label="CM قفله (30 يوم)" value={p.cm_closed_30} />
            <Tile label="التزام SLA (30 يوم)" value={pct(p.sla_met_30, p.sla_total_30)} />
            <Tile label="حالات مفتوحة عليه" value={p.cases_open} />
            <Tile label="حالات واقفة +7 أيام" value={p.cases_stale} bad={p.cases_stale > 0} />
            <Tile label="PPM نفذه (30 يوم)" value={p.ppm_done_30} />
            <Tile label="جولات مرور (30 يوم)" value={p.walks_30} />
            <Tile label="حضور (30 يوم)" value={p.present_30} />
            <Tile label="غياب (30 يوم)" value={p.absent_30} bad={p.absent_30 > 0} />
          </Grid>
        </div>
      )}
      <H>مقارنة الفريق</H>
      <div className="card card-pad" style={{ overflow: 'auto' }}>
        <table style={{ width: '100%', fontSize: 13, textAlign: 'center' }}>
          <thead><tr><th style={{ textAlign: 'start' }}>الاسم</th><th>CM مفتوح</th><th>متأخر</th><th>قفل 30 يوم</th><th>SLA</th><th>حالات</th><th>PPM</th><th>مرور</th></tr></thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.id} style={{ cursor: 'pointer' }} onClick={() => setSel(r.id)}>
                <td style={{ textAlign: 'start' }}>{r.name}</td><td>{r.cm_open}</td><td>{r.cm_late}</td><td>{r.cm_closed_30}</td>
                <td>{pct(r.sla_met_30, r.sla_total_30)}</td><td>{r.cases_open}</td><td>{r.ppm_done_30}</td><td>{r.walks_30}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export function TomorrowAssignment() {
  const [d, err] = useRpc('tomorrow_assignment')
  if (!d) return <Wait err={err} />
  const copy = () => {
    const msg = `توزيع شغل ${d.date}\n` + d.rows.map(r => `مبنى ${r.building}: ${r.who.name || 'محتاج تكليف'} — PPM ${r.ppm}، CM ${r.cm}، حالات ${r.cases}`).join('\n')
    navigator.clipboard?.writeText(msg).then(() => alert('اتنسخ'), () => prompt('انسخ:', msg))
  }
  return (
    <div>
      <div className="muted" style={{ fontSize: 12, marginBottom: 10 }}>التوزيع حسب دوران الأسبوع، ولو مفيش حد عليه المبنى بيتكلف الأقل حِمل. الغايب أو اللي في إجازة بكرة بيتستبعد.</div>
      {d.rows.length === 0 && <div className="card card-pad muted">مفيش شغل مطلوب بكرة</div>}
      {d.rows.map(r => (
        <div key={r.building} className="card card-pad" style={{ marginBottom: 8, display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
          <div><b>{`مبنى ${r.building}`}</b><div className="muted" style={{ fontSize: 13 }}>{`PPM ${r.ppm} — CM ${r.cm} — حالات ${r.cases}`}</div></div>
          <div style={{ textAlign: 'end' }}><b>{r.who.name || 'مفيش حد متاح'}</b>
            <div className="muted" style={{ fontSize: 12 }}>{r.who.reason === 'rotation' ? 'حسب الدوران' : r.who.reason === 'load' ? 'الأقل حِمل' : ''}</div></div>
        </div>
      ))}
      {d.rows.length > 0 && <button className="btn btn-primary btn-sm" onClick={copy}>نسخ التوزيع</button>}
    </div>
  )
}

export function ClosureQuality() {
  const [q, err] = useRpc('closure_quality')
  if (!q) return <Wait err={err} />
  return (
    <div>
      <H>{`درجة جودة القفل (آخر 30 يوم): ${q.score ?? '—'} / 100`}</H>
      <div className="muted" style={{ fontSize: 12, marginBottom: 8 }}>الدرجة من: صورة القفل (30) + ملاحظة واضحة (20) + تحديد الحل (20) + القفل في الميعاد (30).</div>
      <Grid>
        <Tile label="شغلانات اتقفلت" value={q.closed} />
        <Tile label="بصورة قفل" value={q.photo_pct == null ? '—' : q.photo_pct + '%'} />
        <Tile label="بملاحظة واضحة" value={q.note_pct == null ? '—' : q.note_pct + '%'} />
        <Tile label="بتحديد الحل" value={q.solution_pct == null ? '—' : q.solution_pct + '%'} />
        <Tile label="في الميعاد" value={q.ontime_pct == null ? '—' : q.ontime_pct + '%'} />
      </Grid>
      <H>حسب الشخص</H>
      {q.by_person.map((p, i) => <div key={i} className="card card-pad" style={{ marginBottom: 6, fontSize: 13 }}>{`${p.name || 'غير معروف'} — قفل ${p.closed} — درجة ${p.score}`}</div>)}
      <H>أضعف القفلات</H>
      {q.weak.length === 0 && <div className="card card-pad muted">مفيش قفلات ضعيفة</div>}
      {q.weak.map((w, i) => <div key={i} className="card card-pad" style={{ marginBottom: 6, fontSize: 13 }}>{`مبنى ${w.building} — ${w.problem} — درجة ${w.score}`}</div>)}
    </div>
  )
}

export function RepeatWatch() {
  const [r, err] = useRpc('repeat_watch')
  if (!r) return <Wait err={err} />
  return (
    <div>
      <H>أماكن أعطالها بتتكرر (3 مرات أو أكتر في 60 يوم)</H>
      {r.places.length === 0 && <div className="card card-pad muted">مفيش أماكن متكررة</div>}
      {r.places.map((p, i) => <div key={i} className="card card-pad" style={{ marginBottom: 6, fontSize: 13 }}>{`مبنى ${p.building} — ${p.location} — ${p.n} مرة — ${(p.problems || []).join('، ')}`}</div>)}
      <H>وحدات حالاتها بتتكرر (مرتين أو أكتر في 90 يوم)</H>
      {r.units.length === 0 && <div className="card card-pad muted">مفيش وحدات متكررة</div>}
      {r.units.map((u, i) => <div key={i} className="card card-pad" style={{ marginBottom: 6, fontSize: 13 }}>{`مبنى ${u.building || '—'} — وحدة ${u.unit} — ${u.n} مرة`}</div>)}
    </div>
  )
}

export function DecisionQueue() {
  const [rows, err] = useRpc('decision_queue')
  if (!rows) return <Wait err={err} />
  return (
    <div>
      <H>{`قرارات معلّقة (${rows.length})`}</H>
      {rows.length === 0 && <div className="card card-pad muted">مفيش قرارات معلّقة</div>}
      {rows.map((r, i) => (
        <Link key={i} to={r.to} style={{ textDecoration: 'none', color: 'inherit' }}>
          <div className="card card-pad" style={{ marginBottom: 6, fontSize: 13 }}>
            <span className="badge pending">{r.type}</span>{` ${r.ref} — ${r.label} — `}<b>{r.why}</b>
            <span className="muted">{` — من ${Math.max(0, Math.floor((Date.now() - new Date(r.since).getTime()) / 86400000))} يوم`}</span>
          </div>
        </Link>
      ))}
    </div>
  )
}

export function PriorityBoard() {
  const [rows, err] = useRpc('priority_board')
  if (!rows) return <Wait err={err} />
  return (
    <div>
      <div className="muted" style={{ fontSize: 12, marginBottom: 8 }}>أهم 25 بند محتاجين تحرك دلوقتي عبر كل الأقسام، مترتبين بدرجة الأولوية (التأخير ونوع الشغل).</div>
      {rows.length === 0 && <div className="card card-pad muted">مفيش حاجة متأخرة</div>}
      {rows.map((r, i) => (
        <Link key={i} to={r.to} style={{ textDecoration: 'none', color: 'inherit' }}>
          <div className="card card-pad" style={{ marginBottom: 6, fontSize: 13, display: 'flex', gap: 10, alignItems: 'center' }}>
            <b style={{ minWidth: 36 }}>{r.score}</b><span className="badge pending">{r.src}</span><span style={{ flex: 1 }}>{r.label}</span><span className="muted">{r.why}</span>
          </div>
        </Link>
      ))}
    </div>
  )
}

export function Unit360() {
  const [b, setB] = useState('')
  const [u, setU] = useState('')
  const [d, setD] = useState(null)
  const [buildings, setBuildings] = useState([])
  useEffect(() => { supabase.from('ppm_buildings').select('code').order('sort').then(({ data }) => setBuildings((data || []).map(x => x.code))) }, [])
  async function go(e) {
    e.preventDefault()
    const { data } = await supabase.rpc('unit_360', { p_building: b || null, p_unit: u.trim() })
    setD(data || { cases: [], cm: [], quotes: [], tracker: [], orders: [] })
  }
  const Sec = ({ title, rows }) => (
    <div style={{ marginBottom: 10 }}>
      <b>{`${title} (${rows.length})`}</b>
      {rows.map((r, i) => <div key={i} className="card card-pad" style={{ marginTop: 4, fontSize: 13 }}>{`${r.ref || r.place || ''} — ${r.desc} — ${r.status}${r.amount ? ` — ${Number(r.amount).toLocaleString('en-US')} ج.م` : ''} — ${String(r.at).slice(0, 10)}`}</div>)}
    </div>
  )
  return (
    <div>
      <form onSubmit={go} className="card card-pad" style={{ marginBottom: 12, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'end' }}>
        <div className="field" style={{ margin: 0 }}><label>المبنى (اختياري)</label><select value={b} onChange={e => setB(e.target.value)}><option value="">الكل</option>{buildings.map(x => <option key={x}>{x}</option>)}</select></div>
        <div className="field" style={{ margin: 0 }}><label>الوحدة / المكان</label><input required value={u} onChange={e => setU(e.target.value)} placeholder="مثال: E1-K1-4-3" /></div>
        <button className="btn btn-primary btn-sm">عرض تاريخ الوحدة</button>
      </form>
      {d && (
        <div>
          <Sec title="حالات" rows={d.cases} /><Sec title="شغلانات CM" rows={d.cm} /><Sec title="أوامر مقاولين" rows={d.orders} />
          <Sec title="عروض أسعار" rows={d.quotes} /><Sec title="تراكر" rows={d.tracker} />
        </div>
      )}
    </div>
  )
}

export function Readiness() {
  const [r, err] = useRpc('readiness')
  if (!r) return <Wait err={err} />
  const copy = () => {
    const msg = 'نسخة احتياطية — أعداد الجداول\n' + Object.entries(r.manifest).map(([k, v]) => `${k}: ${v}`).join('\n')
    navigator.clipboard?.writeText(msg).then(() => alert('اتنسخ'), () => prompt('انسخ:', msg))
  }
  return (
    <div>
      <H>جودة البيانات</H>
      {r.checks.map((c, i) => (
        <div key={i} className="card card-pad" style={{ marginBottom: 6, display: 'flex', justifyContent: 'space-between', fontSize: 13, outline: c.n > 0 ? '1px solid rgba(229,72,77,.5)' : 'none' }}>
          <span>{c.label}</span><b>{c.n === 0 ? '✓' : c.n}</b>
        </div>
      ))}
      <H>ملخص البيانات (للنسخ الاحتياطي)</H>
      <Grid min={130}>{Object.entries(r.manifest).map(([k, v]) => <Tile key={k} label={k} value={v} />)}</Grid>
      <button className="btn btn-primary btn-sm" onClick={copy}>نسخ الملخص</button>
    </div>
  )
}
