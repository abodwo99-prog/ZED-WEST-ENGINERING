import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabaseClient'
import { StatusBadge, CapacityGauge, capacityColor } from '../components/Badges'

const STATUS_ORDER = ['new', 'assigned', 'scheduled', 'awaiting_workers', 'in_progress', 'stopped', 'overdue', 'completed']

export default function Dashboard() {
  const [orderCounts, setOrderCounts] = useState({})
  const [capacity, setCapacity] = useState([])
  const [recentOrders, setRecentOrders] = useState([])
  const [loading, setLoading] = useState(true)

  async function load() {
    setLoading(true)
    const [ordersRes, capacityRes, recentRes] = await Promise.all([
      supabase.from('orders').select('status'),
      supabase.from('specialty_capacity').select('*'),
      supabase.from('orders').select('id, order_number, unit_number, customer_name, status, priority, created_at, specialties(name)').order('created_at', { ascending: false }).limit(6),
    ])

    const counts = {}
    ;(ordersRes.data || []).forEach(o => { counts[o.status] = (counts[o.status] || 0) + 1 })
    setOrderCounts(counts)
    setCapacity(capacityRes.data || [])
    setRecentOrders(recentRes.data || [])
    setLoading(false)
  }

  useEffect(() => { load() }, [])

  const totalOrders = Object.values(orderCounts).reduce((a, b) => a + b, 0)
  const lowCapacity = capacity.filter(c => capacityColor(c.available_workers) !== 'green')

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>لوحة التحكم</h1>
          <p>نظرة لحظية على الطلبات والعمالة والطاقة الاستيعابية</p>
        </div>
      </div>

      {!loading && lowCapacity.length > 0 && (
        <div className="alert alert-amber">
          ⚠️ تنبيه طاقة استيعابية: {lowCapacity.map(c => `${c.specialty_name} (${c.available_workers} متاح)`).join(' — ')}
        </div>
      )}

      <div className="stat-grid">
        <div className="stat-card accent-brand"><div className="n">{totalOrders}</div><div className="l">إجمالي الطلبات</div></div>
        <div className="stat-card"><div className="n">{orderCounts.new || 0}</div><div className="l">جديد</div></div>
        <div className="stat-card"><div className="n">{orderCounts.awaiting_workers || 0}</div><div className="l">في انتظار العمال</div></div>
        <div className="stat-card accent-good"><div className="n">{orderCounts.in_progress || 0}</div><div className="l">قيد التنفيذ</div></div>
        <div className="stat-card accent-amber"><div className="n">{orderCounts.stopped || 0}</div><div className="l">متوقف</div></div>
        <div className="stat-card accent-bad"><div className="n">{orderCounts.overdue || 0}</div><div className="l">متأخر</div></div>
        <div className="stat-card accent-good"><div className="n">{orderCounts.completed || 0}</div><div className="l">منتهي</div></div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1.1fr 1fr', gap: 20 }}>
        <div className="card card-pad">
          <div className="section-title" style={{ marginTop: 0 }}>أحدث الطلبات</div>
          {recentOrders.length === 0 ? (
            <div className="empty-state">لا توجد طلبات بعد</div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr><th>رقم</th><th>الوحدة</th><th>العميل</th><th>التخصص</th><th>الحالة</th></tr>
                </thead>
                <tbody>
                  {recentOrders.map(o => (
                    <tr key={o.id} className="row-link">
                      <td><Link to={`/orders/${o.id}`}>#{o.order_number}</Link></td>
                      <td>{o.unit_number}</td>
                      <td>{o.customer_name}</td>
                      <td>{o.specialties?.name}</td>
                      <td><StatusBadge status={o.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card card-pad">
          <div className="section-title" style={{ marginTop: 0 }}>الطاقة الاستيعابية للتخصصات</div>
          {capacity.map(c => (
            <div key={c.specialty_id} style={{ marginBottom: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 5 }}>
                <span style={{ fontWeight: 600 }}>{c.specialty_name}</span>
                <span className="muted">{c.available_workers} متاح • {c.on_order_workers} في طلب من {c.total_workers}</span>
              </div>
              <CapacityGauge total={c.total_workers} available={c.available_workers} />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
