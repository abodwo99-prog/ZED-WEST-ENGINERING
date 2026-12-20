import React, { useEffect, useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { DISPATCH } from '../lib/roles'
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
  const { role } = useAuth()
  const [deckBusy, setDeckBusy] = useState(false)
  const [deckErr, setDeckErr] = useState('')
  const [r, setR] = useState(null)
  const [err, setErr] = useState('')
  const [tr, setTr] = useState(null)

  async function downloadDeckFile() {
    setDeckErr(''); setDeckBusy(true)
    const { data, error } = await supabase.rpc('fm_monthly_deck', { p_month: month + '-01' })
    if (error) { setDeckErr(error.message + ' — اتأكد إنك شغلت 29-fm-deck.sql'); setDeckBusy(false); return }
    try { const { downloadDeck } = await import('../lib/fmDeck'); await downloadDeck(data) } catch (e) { setDeckErr('خطأ: ' + (e.message || e)) }
    setDeckBusy(false)
  }
  useEffect(() => {
    supabase.rpc('take_snapshot').then(() => supabase.rpc('trend_report')).then(({ data }) => { if (data) setTr(data) })
  }, [])

  const copyReport = () => {
    const snaps = tr?.snapshots || []
    const last = snaps.length ? snaps[snaps.length - 1].data : {}
    const msg = `التقرير الشهري — ${month}\n` +
      `PPM: ${r.ppm.done}/${r.ppm.total} (${pct(r.ppm.done, r.ppm.total)})\n` +
      `CM: اتفتح ${r.cm.opened} — اتقفل ${r.cm.closed} — SLA ${pct(r.cm.sla_met, r.cm.sla_total)}\n` +
      `أوامر شغل: اتفتح ${r.work_orders.opened} — اتقفل ${r.work_orders.closed}\n` +
      `المدفوعات: ${r.payments.count} طلب — المدفوع ${fmt(r.payments.amount_paid)} ج.م من ${fmt(r.payments.amount_after)}\n` +
      `الوضع الحالي: CM مفتوح ${last.cm_open ?? '—'} (متأخر ${last.cm_late ?? '—'}) — طلبات خدمة مفتوحة ${last.sr_open ?? '—'} — تسريبات مفتوحة ${last.leak_open ?? '—'} — DLP/PQA مفتوح ${last.dlp_open ?? '—'}`
    navigator.clipboard?.writeText(msg).then(() => alert('اتنسخ'), () => prompt('انسخ:', msg))
  }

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
        {r && <button className="btn btn-ghost btn-sm" onClick={copyReport}>نسخ التقرير</button>}
        {DISPATCH.includes(role) && <button className="btn btn-primary btn-sm" disabled={deckBusy} onClick={downloadDeckFile}>{deckBusy ? 'بيجهّز التقرير...' : 'تحميل تقرير FM (PowerPoint)'}</button>}
        {deckErr && <span style={{ color: '#e5484d', fontSize: 13 }}>{deckErr}</span>}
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
      {tr && (
        <div style={{ marginTop: 16 }}>
          <div className="card card-pad" style={{ marginBottom: 10, overflow: 'auto' }}>
            <div style={{ fontWeight: 800, marginBottom: 4 }}>الاتجاه اليومي (لقطة كل يوم)</div>
            <div className="muted" style={{ fontSize: 12, marginBottom: 8 }}>{`اللقطات بتتسجل أوتوماتيك من ${tr.history_since || '—'}. مفيش أرقام متخمنة لأيام قبل كده.`}</div>
            <table style={{ width: '100%', fontSize: 13, textAlign: 'center' }}>
              <thead><tr><th>التاريخ</th><th>CM مفتوح</th><th>CM متأخر</th><th>PPM متأخر</th><th>طلبات خدمة</th><th>منتظر العميل</th><th>تسريبات</th><th>DLP/PQA</th><th>مخزون ناقص</th></tr></thead>
              <tbody>
                {tr.snapshots.slice(-14).map(x => (
                  <tr key={x.d}><td dir="ltr">{x.d}</td><td>{x.data.cm_open}</td><td>{x.data.cm_late}</td><td>{x.data.ppm_late}</td><td>{x.data.sr_open}</td><td>{x.data.sr_pending_customer}</td><td>{x.data.leak_open}</td><td>{x.data.dlp_open}</td><td>{x.data.inv_low}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="card card-pad" style={{ marginBottom: 10 }}>
            <div style={{ fontWeight: 800, marginBottom: 8 }}>CM على مدار الشهور</div>
            {tr.cm_monthly.map(m => (
              <div key={m.month} style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 0', borderBottom: '1px solid rgba(var(--fg),.08)' }}>
                <span dir="ltr">{m.month}</span><b>{`اتفتح ${m.opened} — اتقفل ${m.closed} — SLA ${pct(m.sla_met, m.sla_total)}`}</b>
              </div>
            ))}
          </div>
          <div className="card card-pad">
            <div style={{ fontWeight: 800, marginBottom: 8 }}>الحالات على مدار الشهور</div>
            {tr.cases_monthly.map(m => (
              <div key={m.month + m.kind} style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 0', borderBottom: '1px solid rgba(var(--fg),.08)' }}>
                <span><span dir="ltr">{m.month}</span>{' — ' + (KIND[m.kind] || m.kind)}</span><b>{`اتفتح ${m.opened} — تمت ${m.done} — تم التحقق ${m.verified}`}</b>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
