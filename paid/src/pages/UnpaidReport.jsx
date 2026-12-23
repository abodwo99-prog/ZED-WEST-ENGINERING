import React, { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabaseClient'
import { StageBadge } from '../components/Badges'
import { STAGE_LABELS } from '../lib/roles'
import { downloadCsv, fetchAll } from '../lib/exportCsv'
import { refOf } from '../lib/orderRef'

const PAY = { unpaid: 'لم يتم الدفع', unpaid_pending: 'متابعة بدون دفع (بانتظار الموافقة/الدفع لاحقًا)' }
const money = n => (n === null || n === undefined ? '' : Number(n).toLocaleString('en-US', { minimumFractionDigits: 2 }))

// تقرير: كل الطلبات غير المدفوعة بكل مراحلها
export default function UnpaidReport() {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [stage, setStage] = useState('')
  const [q, setQ] = useState('')

  useEffect(() => {
    fetchAll(() => supabase.from('orders')
      .select('id, order_number, order_ref, unit_number, customer_name, customer_phone, stage, payment_status, estimated_cost, created_at, specialties(name), contractors(name)')
      .neq('payment_status', 'paid').neq('payment_status', 'not_required').order('created_at', { ascending: false }))
      .then(d => { setRows(d); setLoading(false) })
      .catch(e => { alert('خطأ: ' + e.message); setLoading(false) })
  }, [])

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase()
    return rows.filter(r => (!stage || r.stage === stage) &&
      (!t || [r.unit_number, r.customer_name, r.customer_phone, r.order_ref || String(r.order_number)].some(v => (v || '').toLowerCase().includes(t))))
  }, [rows, stage, q])
  const total = shown.reduce((a, r) => a + (Number(r.estimated_cost) || 0), 0)
  const byStage = useMemo(() => {
    const m = {}
    shown.forEach(r => { m[r.stage] = (m[r.stage] || 0) + 1 })
    return Object.entries(m)
  }, [shown])

  function exportCsv() {
    downloadCsv(`unpaid-orders-${new Date().toISOString().slice(0, 10)}.csv`,
      ['SR NO', 'الوحدة', 'العميل', 'الهاتف', 'التخصص', 'المقاول', 'المرحلة', 'حالة الدفع', 'التكلفة', 'تاريخ الطلب'],
      shown.map(r => [refOf(r), r.unit_number, r.customer_name, r.customer_phone, r.specialties?.name, r.contractors?.name,
        STAGE_LABELS[r.stage] || r.stage, PAY[r.payment_status] || r.payment_status, r.estimated_cost, new Date(r.created_at).toLocaleDateString('en-GB')]))
  }

  return (
    <div>
      <div className="page-header">
        <div><h1>تقرير الطلبات غير المدفوعة</h1><p>{shown.length} طلب{total ? ` • إجمالي التكلفة ${money(total)} ج.م` : ''}</p></div>
        <button className="btn btn-primary" disabled={!shown.length} onClick={exportCsv}>⬇ تصدير Excel (CSV)</button>
      </div>
      <div className="card card-pad" style={{ marginBottom: 14, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <input style={{ flex: '1 1 240px' }} placeholder="بحث: وحدة / عميل / هاتف / SR NO" value={q} onChange={e => setQ(e.target.value)} />
        <select value={stage} onChange={e => setStage(e.target.value)}>
          <option value="">كل المراحل</option>
          {Object.entries(STAGE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>
      {byStage.length > 0 && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        {byStage.map(([k, n]) => <span key={k} className="badge">{STAGE_LABELS[k] || k}: {n}</span>)}
      </div>}
      <div className="card">
        <div className="table-wrap">
          <table>
            <thead><tr><th>SR NO</th><th>الوحدة</th><th>العميل</th><th>الهاتف</th><th>التخصص</th><th>المقاول</th><th>المرحلة</th><th>حالة الدفع</th><th>التكلفة</th><th>التاريخ</th></tr></thead>
            <tbody>
              {loading && <tr><td colSpan={10} className="muted">جارِ التحميل…</td></tr>}
              {!loading && shown.length === 0 && <tr><td colSpan={10}><div className="empty-state">لا توجد طلبات غير مدفوعة</div></td></tr>}
              {shown.map(r => (
                <tr key={r.id}>
                  <td><Link to={`/orders/${r.id}`} style={{ fontWeight: 700 }}>{refOf(r)}</Link></td>
                  <td>{r.unit_number}</td><td>{r.customer_name}</td><td>{r.customer_phone || '—'}</td>
                  <td>{r.specialties?.name || '—'}</td><td>{r.contractors?.name || '—'}</td>
                  <td><StageBadge stage={r.stage} /></td><td>{PAY[r.payment_status] || r.payment_status}</td>
                  <td>{money(r.estimated_cost) || '—'}</td><td>{new Date(r.created_at).toLocaleDateString('ar-EG')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
