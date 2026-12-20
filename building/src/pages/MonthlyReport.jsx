import React, { useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { cairoToday } from '../lib/bm'

const pct = (a, b) => (b ? Math.round((a / b) * 100) + '%' : '—')
const fmt = v => Number(v || 0).toLocaleString('en-US', { maximumFractionDigits: 0 })
const KIND = { leak: 'تعويضات التسريبات', sr: 'طلبات الخدمة', dlp: 'DLP', pqa: 'PQA' }
const PRI = { emergency: 'طارئ', p1: 'أولوية 1', p2: 'أولوية 2', long: 'مدى طويل' }

function Block({ title, rows }) {
  return (
    <div className="card card-pad" style={{ marginBottom: 10, breakInside: 'avoid' }}>
      <div style={{ fontWeight: 800, marginBottom: 8 }}>{title}</div>
      {rows.map(([k, v]) => (
        <div key={k} style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 0', borderBottom: '1px solid rgba(var(--fg),.08)' }}>
          <span>{k}</span><b>{v}</b>
        </div>
      ))}
    </div>
  )
}

export default function MonthlyReport() {
  const [month, setMonth] = useState(cairoToday().slice(0, 7))
  const [r, setR] = useState(null)
  const [err, setErr] = useState('')

  useEffect(() => {
    setR(null); setErr('')
    supabase.rpc('monthly_report', { p_month: month + '-01' }).then(({ data, error }) => {
      if (error) setErr(error.message); else setR(data)
    })
  }, [month])

  return (
    <div>
      <div className="page-header"><div><h1>التقرير الشهري</h1><p>ملخص شغل صيانة المباني للشهر</p></div></div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 12, alignItems: 'center' }}>
        <input type="month" value={month} onChange={e => e.target.value && setMonth(e.target.value)} style={{ maxWidth: 180 }} />
        <button className="btn btn-primary btn-sm" onClick={() => window.print()}>طباعة / PDF</button>
      </div>
      {err && <div className="card card-pad" style={{ color: 'var(--danger, #e5484d)' }}>{'خطأ: ' + err + ' — اتأكد إنك شغلت 18-reports.sql'}</div>}
      {!r && !err && <div className="card card-pad muted">بيحمّل...</div>}
      {r && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(300px,1fr))', gap: 10 }}>
          <Block title="الصيانة الدورية PPM" rows={[
            ['إجمالي المهام', r.ppm.total], ['تم', r.ppm.done], ['لم يتم', r.ppm.not_done], ['لسه', r.ppm.pending], ['نسبة الإنجاز', pct(r.ppm.done, r.ppm.total)],
          ]} />
          <Block title="الصيانة التصحيحية CM" rows={[
            ['اتفتح', r.cm.opened], ['اتقفل', r.cm.closed], ['لسه مفتوح', r.cm.still_open],
            ['الالتزام بالـ SLA', pct(r.cm.sla_met, r.cm.sla_total)],
            ...Object.entries(r.cm.by_priority || {}).map(([k, v]) => [PRI[k] || k, v]),
          ]} />
          <Block title="أوامر الشغل للمقاولين" rows={[['اتفتح', r.work_orders.opened], ['اتقفل', r.work_orders.closed]]} />
          <Block title="الحالات" rows={Object.entries(r.cases || {}).map(([k, v]) => [KIND[k] || k, `${v.opened} (اتقفل ${v.closed})`])
            .concat(Object.keys(r.cases || {}).length ? [] : [['مفيش حالات', '—']])} />
          <Block title="المدفوعات" rows={[
            ['عدد الطلبات', r.payments.count], ['مدفوع', r.payments.paid],
            ['إجمالي بعد الضريبة', fmt(r.payments.amount_after) + ' ج.م'], ['المدفوع بعد الضريبة', fmt(r.payments.amount_paid) + ' ج.م'],
          ]} />
          <Block title="المرور والحضور" rows={[
            ['جولات المرور', r.walk.rounds], ['أيام حضور', r.attendance.present], ['غياب', r.attendance.absent], ['إجازة', r.attendance.leave],
          ]} />
          <Block title="المخزون (الوضع الحالي)" rows={[
            ['عدد الأصناف', r.inventory.items], ['تحت الحد الأدنى', r.inventory.low], ['القيمة قبل الضريبة', fmt(r.inventory.value) + ' ج.م'],
          ]} />
        </div>
      )}
    </div>
  )
}
