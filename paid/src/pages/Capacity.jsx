import React, { useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { CapacityBadge, StatusBadge } from '../components/Badges'
import { useAuth } from '../context/AuthContext'
import { refOf } from '../lib/orderRef'

export default function Capacity() {
  const { profile } = useAuth()
  const [rows, setRows] = useState([])
  const [activeWorkers, setActiveWorkers] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    supabase.from('specialty_capacity').select('*').then(({ data }) => {
      setRows(data || [])
      setLoading(false)
    })
    supabase.from('order_workers').select(
      'worker_id, assigned_at, workers(name, specialties(name), contractors(name)), orders(order_number, order_ref, unit_number, customer_name, status)'
    ).is('released_at', null).neq('orders.status', 'completed').order('assigned_at', { ascending: false }).then(({ data }) => {
      setActiveWorkers(data || [])
    })
  }, [])

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>لوحة الطاقة الاستيعابية</h1>
          <p>حاضر = حضر اليوم. في طلب = حاضر ومتسند لطلب لم يُغلق أو بحالة مشغول. متاح = حاضر وجهاز التخصيص يعرضه (حالة available وغير مشغول).</p>
        </div>
      </div>

      <div className="card">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>التخصص</th><th>إجمالي العمال</th><th>حاضر</th><th>غائب</th><th>في طلب</th><th>متاح</th><th>الحالة</th>
              </tr>
            </thead>
            <tbody>
              {loading && <tr><td colSpan={7} className="muted" style={{ padding: 20 }}>جارِ التحميل...</td></tr>}
              {!loading && rows.length === 0 && <tr><td colSpan={7}><div className="empty-state">لا توجد تخصصات بعد</div></td></tr>}
              {rows.map(r => (
                <tr key={r.specialty_id}>
                  <td style={{ fontWeight: 600 }}>{r.specialty_name}</td>
                  <td>{r.total_workers}</td>
                  <td>{r.present_workers}</td>
                  <td>{r.absent_workers}</td>
                  <td>{r.available_workers}</td>
                  <td>{r.on_order_workers}</td>
                  <td><CapacityBadge available={r.available_workers} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <div className="section-title" style={{ marginTop: 0 }}>العمال في الطلبات حالياً</div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>العامل</th><th>التخصص</th>{profile?.role === 'admin' && <th>المقاول</th>}<th>SR NO</th><th>الوحدة</th><th>العميل</th><th>الحالة</th><th>وقت التخصيص</th></tr>
            </thead>
            <tbody>
              {activeWorkers.length === 0 && <tr><td colSpan={profile?.role === 'admin' ? 8 : 7}><div className="empty-state">لا يوجد عمال في طلبات حالياً</div></td></tr>}
              {activeWorkers.map(aw => (
                <tr key={aw.worker_id + aw.orders?.id}>
                  <td style={{ fontWeight: 600 }}>{aw.workers?.name}</td>
                  <td>{aw.workers?.specialties?.name}</td>
                  {profile?.role === 'admin' && <td>{aw.workers?.contractors?.name}</td>}
                  <td>{refOf(aw.orders)}</td>
                  <td>{aw.orders?.unit_number}</td>
                  <td>{aw.orders?.customer_name}</td>
                  <td><StatusBadge status={aw.orders?.status} /></td>
                  <td className="muted">{aw.assigned_at ? new Date(aw.assigned_at).toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' }) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
