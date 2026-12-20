import React, { useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'

const level = r => (r >= 30 ? ['خطر عالي', 'postponed'] : r >= 10 ? ['خطر متوسط', 'pending'] : ['وضع كويس', 'done'])

export default function Building360() {
  const [rows, setRows] = useState(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    supabase.rpc('building_360').then(({ data, error }) => { if (error) setErr(error.message); else setRows(data || []) })
  }, [])
  if (err) return <div className="card card-pad" style={{ color: 'var(--danger, #e5484d)' }}>{'خطأ: ' + err + ' — اتأكد إنك شغلت 19-building-360.sql'}</div>
  if (!rows) return <div className="card card-pad muted">بيحمّل...</div>
  return (
    <div>
      <div className="muted" style={{ fontSize: 12, marginBottom: 10 }}>ترتيب المباني من الأكثر خطورة. الدرجة بتتحسب من: CM متأخر، PPM متأخر أو متفوّت، حالات واقفة أكتر من 7 أيام، وأوامر شغل مفتوحة.</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(250px,1fr))', gap: 10 }}>
        {rows.map(r => {
          const [lbl, cls] = level(r.risk)
          return (
            <div key={r.building} className="card card-pad">
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <b>{`مبنى ${r.building}`}</b><span className={'badge ' + cls}>{lbl}</span>
              </div>
              <div style={{ fontSize: 13, marginTop: 8, lineHeight: 1.9 }}>
                <div>{`CM مفتوح: ${r.cm_open} (متأخر ${r.cm_late})`}</div>
                <div>{`PPM متأخر: ${r.ppm_late} — متفوّت: ${r.ppm_missed}`}</div>
                <div>{`حالات مفتوحة: ${r.cases_open} (واقفة ${r.cases_stale})`}</div>
                <div>{`أوامر شغل مفتوحة: ${r.wo_open}`}</div>
                <div className="muted">{`درجة المخاطر: ${r.risk}`}</div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
