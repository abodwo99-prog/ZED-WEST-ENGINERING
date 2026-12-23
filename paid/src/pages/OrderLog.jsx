import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabaseClient'
import { StatusBadge, PriorityBadge } from '../components/Badges'
import { refOf } from '../lib/orderRef'

export default function OrderLog() {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')

  useEffect(() => {
    supabase
      .from('order_log')
      .select('*')
      .order('created_at', { ascending: false })
      .then(({ data }) => {
        setRows(data || [])
        setLoading(false)
      })
  }, [])

  const q = search.trim().toLowerCase()
  const filtered = q
    ? rows.filter(r =>
        String(r.order_ref || r.order_number || '').includes(q) ||
        (r.unit_number || '').toLowerCase().includes(q) ||
        (r.customer_name || '').toLowerCase().includes(q) ||
        (r.created_by_label || '').toLowerCase().includes(q) ||
        (r.last_tracked_by_label || '').toLowerCase().includes(q) ||
        (r.closed_by_label || '').toLowerCase().includes(q)
      )
    : rows

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>سجل الطلبات</h1>
          <p>تتبّع كل طلب: من سجّله، من تابعه، ومن أغلقه</p>
        </div>
      </div>

      <div className="card card-pad" style={{ marginBottom: 16 }}>
        <div className="field" style={{ marginBottom: 0 }}>
          <label>بحث بـ SR NO أو الوحدة أو العميل أو اسم الأدمن</label>
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="بحث..."
          />
        </div>
      </div>

      <div className="card">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>SR NO</th>
                <th>الوحدة</th>
                <th>العميل</th>
                <th>الحالة</th>
                <th>الأولوية</th>
                <th>سجّله</th>
                <th>تابعه</th>
                <th>أغلقه</th>
                <th>وقت الإغلاق</th>
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr><td colSpan={9} className="muted">جارِ التحميل...</td></tr>
              )}
              {!loading && filtered.length === 0 && (
                <tr><td colSpan={9}><div className="empty-state">لا توجد طلبات</div></td></tr>
              )}
              {filtered.map(r => (
                <tr key={r.order_id} className="row-link">
                  <td><Link to={`/orders/${r.order_id}`}>{refOf(r)}</Link></td>
                  <td>{r.unit_number}</td>
                  <td>{r.customer_name}</td>
                  <td><StatusBadge status={r.status} /></td>
                  <td><PriorityBadge priority={r.priority} /></td>
                  <td>{r.created_by_label || '—'}</td>
                  <td>{r.last_tracked_by_label || '—'}</td>
                  <td>{r.closed_by_label || '—'}</td>
                  <td className="muted">{r.closed_at ? new Date(r.closed_at).toLocaleString('ar-EG') : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}