import React, { useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { KINDS } from '../lib/cases'

const LV = { high: ['خطر عالي', 'postponed'], medium: ['خطر متوسط', 'pending'], low: ['وضع كويس', 'done'] }
const CONF = { low: 'ثقة التوقع: منخفضة — الداتا لسه قليلة', medium: 'ثقة التوقع: متوسطة', high: 'ثقة التوقع: عالية' }
const PRI = { emergency: 'طارئ', p1: 'أولوية 1', p2: 'أولوية 2', long: 'مدى طويل' }
const STAGE = { not_submitted: 'لم يُقدَّم', pr: 'طلب شراء (PR)', po_draft: 'أمر شراء مسودة', po_confirmed: 'أمر شراء مؤكد', invoiced: 'فاتورة', submitted: 'مُقدَّم للدفع' }
const dt = s => (s ? String(s).slice(0, 16).replace('T', ' ') : '')
const days = d => Math.max(0, Math.floor((Date.now() - new Date(d).getTime()) / 86400000))

export default function Forecast() {
  const [f, setF] = useState(null)
  const [p, setP] = useState(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    supabase.rpc('risk_forecast').then(({ data, error }) => { if (error) setErr(error.message); else setF(data) })
    supabase.rpc('tomorrow_plan').then(({ data, error }) => { if (error) setErr(error.message); else setP(data) })
  }, [])
  if (err) return <div className="card card-pad" style={{ color: 'var(--danger, #e5484d)' }}>{'خطأ: ' + err + ' — اتأكد إنك شغلت 20-forecast-snapshots.sql'}</div>
  if (!f || !p) return <div className="card card-pad muted">بيحمّل...</div>

  const chase = () => {
    const lines = (p.cases || []).map(c => `${KINDS[c.kind].prefix}-${c.case_no} — ${c.building ? 'مبنى ' + c.building : ''} — ${c.description}${c.next_action ? ' — المطلوب: ' + c.next_action : ''}${c.awaiting ? ' — مستني: ' + c.awaiting : ''}`)
    const msg = `خطة متابعة ${p.date}\n` + lines.join('\n')
    navigator.clipboard?.writeText(msg).then(() => alert('اتنسخت'), () => prompt('انسخ:', msg))
  }

  return (
    <div>
      <div className="card card-pad" style={{ marginBottom: 10 }}>
        <b>{CONF[f.confidence]}</b>
        <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>{`التوقع بيتحسب أوتوماتيك من بيانات النظام (${f.history_days} يوم تاريخ). كل ما الداتا تتراكم بيبقى أدق من غير أي تدخل.`}</div>
      </div>

      <div style={{ fontWeight: 800, margin: '14px 0 8px' }}>توقع المخاطر للأسبوع الجاي</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(250px,1fr))', gap: 10 }}>
        {f.buildings.map(b => {
          const [lbl, cls] = LV[b.level]
          return (
            <div key={b.building} className="card card-pad">
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><b>{`مبنى ${b.building}`}</b><span className={'badge ' + cls}>{lbl}</span></div>
              <div style={{ fontSize: 13, marginTop: 8, lineHeight: 1.9 }}>
                <div>{`CM متوقع جديد: ${b.cm_expected_7d}${b.cm_trend > 0 ? ' (في زيادة ↑)' : b.cm_trend < 0 ? ' (في نزول ↓)' : ''}`}</div>
                <div>{`CM مفتوح: ${b.cm_open} (متأخر ${b.cm_late}) — SLA هيخلص خلال 48 ساعة: ${b.cm_soon}`}</div>
                <div>{`PPM متأخر: ${b.ppm_late} — مستحق خلال 7 أيام: ${b.ppm_due7}`}</div>
                <div>{`حالات واقفة: ${b.cases_stale} — ميعادها خلال 7 أيام: ${b.cases_due7}`}</div>
                <div className="muted">{`درجة المخاطر: ${b.score}`}</div>
              </div>
            </div>
          )
        })}
      </div>

      <div style={{ fontWeight: 800, margin: '20px 0 8px' }}>{`خطة بكرة — ${p.date}`}</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(300px,1fr))', gap: 10 }}>
        <div className="card card-pad">
          <b>صيانة دورية (PPM) المطلوبة</b>
          {p.ppm.length === 0 && <div className="muted" style={{ fontSize: 13 }}>مفيش</div>}
          {p.ppm.map(x => <div key={x.building} style={{ fontSize: 13 }}>{`مبنى ${x.building}: ${x.n} مهمة بكرة${x.today ? ` + ${x.today} النهارده لسه ما اتنفذتش` : ''}${x.late ? ` + ${x.late} متأخرة` : ''}`}</div>)}
        </div>
        <div className="card card-pad">
          <b>شغلانات CM ميعادها لحد بكرة</b>
          {p.cm.length === 0 && <div className="muted" style={{ fontSize: 13 }}>مفيش</div>}
          {p.cm.map(c => <div key={c.id} style={{ fontSize: 13 }}>{`${PRI[c.priority] || c.priority} — مبنى ${c.building} — ${c.problem} — ${dt(c.due_at)}`}</div>)}
        </div>
        <div className="card card-pad">
          <b>مدفوعات محتاجة تحريك</b>
          {p.pay.length === 0 && <div className="muted" style={{ fontSize: 13 }}>مفيش</div>}
          {p.pay.map(x => <div key={x.ref_no} style={{ fontSize: 13 }}>{`دفع #${x.ref_no} — ${x.description} — ${STAGE[x.stage]} — من ${days(x.stage_since)} يوم`}</div>)}
        </div>
        <div className="card card-pad">
          <b>حالات محتاجة تتحقق منها (تمت)</b>
          {p.verify.length === 0 && <div className="muted" style={{ fontSize: 13 }}>مفيش</div>}
          {p.verify.map(c => <div key={c.id} style={{ fontSize: 13 }}>{`${KINDS[c.kind].prefix}-${c.case_no} — ${c.building ? 'مبنى ' + c.building + ' — ' : ''}${c.description}`}</div>)}
        </div>
      </div>
      <div className="card card-pad" style={{ marginTop: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <b>قايمة متابعة الحالات (ميعادها جه أو واقفة من أكتر من 7 أيام)</b>
          {p.cases.length > 0 && <button className="btn btn-primary btn-sm" onClick={chase}>نسخ القايمة</button>}
        </div>
        {p.cases.length === 0 && <div className="muted" style={{ fontSize: 13 }}>مفيش</div>}
        {p.cases.map(c => (
          <div key={c.id} style={{ fontSize: 13, marginTop: 4 }}>
            {`${KINDS[c.kind].prefix}-${c.case_no} — ${c.building ? 'مبنى ' + c.building + ' — ' : ''}${c.description}`}
            <span className="muted">{`${c.next_action ? ' — المطلوب: ' + c.next_action : ''}${c.awaiting ? ' — مستني: ' + c.awaiting : ''}${c.next_date ? ' — بتاريخ: ' + c.next_date : ''}`}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
