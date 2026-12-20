import React, { useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import ScreenShell from './ScreenShell'

const KIND = { leak: 'تسريب', sr: 'SR', pqa: 'PQA', dlp: 'DLP' }
const dt = s => (s ? new Date(s).toLocaleDateString('ar-EG') : '—')
const H = ({ children }) => <div style={{ fontWeight: 800, margin: '14px 0 8px' }}>{children}</div>

function Stars({ value, onChange, label }) {
  return (
    <div className="field"><label>{label}</label>
      <div style={{ display: 'flex', gap: 4 }}>
        {[1, 2, 3, 4, 5].map(n => (
          <button key={n} type="button" onClick={() => onChange(n === value ? 0 : n)}
            style={{ fontSize: 24, background: 'none', border: 'none', cursor: 'pointer', color: n <= value ? '#f5b324' : 'rgba(255,255,255,.3)' }}>★</button>
        ))}
      </div>
    </div>
  )
}

function Pending() {
  const { user } = useAuth()
  const [rows, setRows] = useState(null)
  const [err, setErr] = useState('')
  const [open, setOpen] = useState('')
  const [f, setF] = useState({ overall: 0, speed: 0, quality: 0, channel: 'phone', comment: '' })
  const [msg, setMsg] = useState('')
  const load = () => supabase.rpc('csat_pending').then(({ data, error }) => { if (error) setErr(error.message); else setRows(data) })
  useEffect(() => { load() }, [])
  async function save(c) {
    if (!f.overall) { setMsg('اختار التقييم العام'); return }
    const { error } = await supabase.from('csat').insert({
      case_id: c.id, overall: f.overall, speed: f.speed || null, quality: f.quality || null,
      channel: f.channel, comment: f.comment.trim() || null, created_by: user?.id,
    })
    setMsg(error ? 'خطأ: ' + error.message : 'اتسجّل التقييم')
    if (!error) { setOpen(''); setF({ overall: 0, speed: 0, quality: 0, channel: 'phone', comment: '' }); load() }
  }
  if (err) return <div className="card card-pad" style={{ color: '#e5484d' }}>{'خطأ: ' + err + ' — اتأكد إنك شغلت 28-pay-access-csat.sql'}</div>
  if (!rows) return <div className="card card-pad muted">بيحمّل...</div>
  return (
    <div>
      {msg && <div className="card card-pad" style={{ marginBottom: 8 }}>{msg}</div>}
      {rows.length === 0 && <div className="card card-pad muted">لسه مفيش حالات اتقفلت مستنية تقييم.</div>}
      {rows.map(c => (
        <div key={c.id} className="card card-pad" style={{ marginBottom: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <div><b>{KIND[c.kind]}-{c.case_no}</b> — {c.building || '—'} {c.unit || ''}<div style={{ fontSize: 13 }}>{c.description}</div>
              <div className="muted" style={{ fontSize: 12 }}>اتقفلت: {dt(c.closed_at)}</div></div>
            <button className="btn btn-primary btn-sm" onClick={() => setOpen(open === c.id ? '' : c.id)}>{open === c.id ? 'إلغاء' : 'سجّل تقييم'}</button>
          </div>
          {open === c.id && (
            <div style={{ marginTop: 10, borderTop: '1px solid rgba(255,255,255,.12)', paddingTop: 10 }}>
              <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
                <Stars label="تقييم عام" value={f.overall} onChange={v => setF({ ...f, overall: v })} />
                <Stars label="السرعة" value={f.speed} onChange={v => setF({ ...f, speed: v })} />
                <Stars label="الجودة" value={f.quality} onChange={v => setF({ ...f, quality: v })} />
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <div className="field"><label>طريقة التواصل</label>
                  <select value={f.channel} onChange={e => setF({ ...f, channel: e.target.value })}><option value="phone">تليفون</option><option value="visit">زيارة</option><option value="message">رسالة</option></select></div>
                <div className="field" style={{ flex: 1, minWidth: 200 }}><label>ملاحظة</label><input value={f.comment} onChange={e => setF({ ...f, comment: e.target.value })} /></div>
              </div>
              <button className="btn btn-primary btn-sm" onClick={() => save(c)}>حفظ التقييم</button>
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

const Tile = ({ label, value }) => <div className="card card-pad" style={{ textAlign: 'center' }}><div style={{ fontSize: 24, fontWeight: 800 }}>{value ?? '—'}</div><div className="muted" style={{ fontSize: 12 }}>{label}</div></div>
const stars = n => '★'.repeat(n) + '☆'.repeat(5 - n)

function Results() {
  const [s, setS] = useState(null)
  const [err, setErr] = useState('')
  useEffect(() => { supabase.rpc('csat_stats').then(({ data, error }) => { if (error) setErr(error.message); else setS(data) }) }, [])
  if (err) return <div className="card card-pad" style={{ color: '#e5484d' }}>{'خطأ: ' + err}</div>
  if (!s) return <div className="card card-pad muted">بيحمّل...</div>
  return (
    <div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 10, marginBottom: 10 }}>
        <Tile label="نسبة الرضا (4 و 5)" value={s.satisfied_pct == null ? null : s.satisfied_pct + '%'} />
        <Tile label="متوسط التقييم" value={s.avg_overall} />
        <Tile label="متوسط السرعة" value={s.avg_speed} />
        <Tile label="متوسط الجودة" value={s.avg_quality} />
        <Tile label="عدد التقييمات" value={s.responses} />
        <Tile label="مستني تقييم" value={s.pending} />
      </div>
      <H>حسب النوع</H>
      {s.by_kind.length === 0 && <div className="card card-pad muted">لسه مفيش تقييمات.</div>}
      {s.by_kind.map(k => <div key={k.kind} className="card card-pad" style={{ marginBottom: 6, display: 'flex', justifyContent: 'space-between' }}><b>{KIND[k.kind]}</b><span>{k.avg} ({k.n})</span></div>)}
      <H>درجات منخفضة تحتاج متابعة</H>
      {s.low.length === 0 && <div className="card card-pad muted">مفيش درجات منخفضة.</div>}
      {s.low.map((r, i) => <div key={i} className="card card-pad" style={{ marginBottom: 6, outline: '1px solid rgba(229,72,77,.5)', fontSize: 13 }}>
        <b>{KIND[r.kind]}-{r.case_no}</b> — {r.building || '—'} {r.unit || ''} — <span style={{ color: '#f5b324' }}>{stars(r.overall)}</span>{r.comment ? ` — ${r.comment}` : ''}</div>)}
      <H>آخر التقييمات</H>
      {s.recent.map((r, i) => <div key={i} className="card card-pad" style={{ marginBottom: 6, fontSize: 13 }}>
        <b>{KIND[r.kind]}-{r.case_no}</b> — {r.building || '—'} {r.unit || ''} — <span style={{ color: '#f5b324' }}>{stars(r.overall)}</span>{r.comment ? ` — ${r.comment}` : ''} <span className="muted">{dt(r.at)}</span></div>)}
    </div>
  )
}

export default function CsatScreen() {
  return (
    <ScreenShell title="رضا العملاء" subtitle="تقييم العميل بعد قفل الحالة"
      tabs={[{ key: 'p', label: 'مستني تقييم', render: () => <Pending /> }, { key: 'r', label: 'النتائج', render: () => <Results /> }]} />
  )
}
