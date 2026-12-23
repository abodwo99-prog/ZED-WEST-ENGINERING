import React, { useEffect, useMemo, useState } from 'react'
import * as XLSX from 'xlsx'
import UnpaidReport from './UnpaidReport'
import { supabase } from '../lib/supabaseClient'
import { STATUS_LABELS } from '../components/Badges'
import {
  ChartToggle, OrdersLine, StatusDonut, PriorityBar, ContractorsBar,
  WorkersBar, SpecialtiesBar, PartsBar, RatingsDonut, ContractorDetailCharts,
} from '../components/ReportCharts'
import { refOf } from '../lib/orderRef'

const TABS = [
  { key: 'orders', label: 'تقرير الطلبات' },
  { key: 'contractors', label: 'تقرير المقاولين' },
  { key: 'contractor_detail', label: 'تقرير مقاول محدد' },
  { key: 'workers', label: 'تقرير العمال' },
  { key: 'specialties', label: 'تقرير التخصصات' },
  { key: 'parts', label: 'قطع الغيار والخامات' },
  { key: 'ratings', label: 'تقييمات العملاء' },
  { key: 'unpaid', label: 'غير المدفوع' },
]

export default function Reports() {
  const [tab, setTab] = useState('orders')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [loading, setLoading] = useState(false)
  const [view, setView] = useState('table')

  const [orders, setOrders] = useState([])
  const [contractors, setContractors] = useState([])
  const [workers, setWorkers] = useState([])
  const [specialties, setSpecialties] = useState([])
  const [parts, setParts] = useState([])
  const [ratings, setRatings] = useState([])
  const [allContractors, setAllContractors] = useState([])
  const [selectedContractorId, setSelectedContractorId] = useState('')
  const [contractorDetail, setContractorDetail] = useState({ workers: [], orders: [], attendance: [] })

  async function loadAll() {
    setLoading(true)
    let oq = supabase.from('orders').select('id, order_number, order_ref, unit_number, customer_name, status, priority, contractor_id, specialty_id, created_at, start_time, actual_end_time, deadline_time, contractors(name), specialties(name)')
    if (from) oq = oq.gte('created_at', from)
    if (to) oq = oq.lte('created_at', to + 'T23:59:59')
    const [{ data: o }, { data: cp }, { data: w }, { data: cap }, { data: sp }, { data: mat }, { data: rt }, { data: allC }] = await Promise.all([
      oq,
      supabase.from('contractor_performance').select('*'),
      supabase.from('workers').select('id, name, contractor_id, specialty_id, active, contractors(name), specialties(name)'),
      supabase.from('specialty_capacity').select('*'),
      supabase.from('order_spare_parts').select('name, quantity, unit, cost, order_id'),
      supabase.from('order_materials').select('name, quantity, unit, cost, order_id'),
      supabase.from('order_ratings').select('*, orders(order_number, order_ref, unit_number, customer_name)').order('created_at', { ascending: false }),
      supabase.from('contractors').select('id, name').order('name'),
    ])
    setOrders(o || [])
    setContractors(cp || [])
    setSpecialties(cap || [])
    setParts({ spareParts: sp || [], materials: mat || [] })
    setRatings(rt || [])
    setAllContractors(allC || [])

    // بيانات العمال: الحضور + مشاركة في الطلبات
    if (w) {
      const workerIds = w.map(x => x.id)
      const [{ data: att }, { data: ow }] = await Promise.all([
        supabase.from('attendance').select('worker_id, status').in('worker_id', workerIds.length ? workerIds : ['00000000-0000-0000-0000-000000000000']),
        supabase.from('order_workers').select('worker_id, order_id').in('worker_id', workerIds.length ? workerIds : ['00000000-0000-0000-0000-000000000000']),
      ])
      const attByWorker = {}
      ;(att || []).forEach(a => {
        attByWorker[a.worker_id] = attByWorker[a.worker_id] || { present: 0, absent: 0 }
        if (a.status === 'present') attByWorker[a.worker_id].present++
        if (a.status === 'absent') attByWorker[a.worker_id].absent++
      })
      const ordersByWorker = {}
      ;(ow || []).forEach(r => { ordersByWorker[r.worker_id] = (ordersByWorker[r.worker_id] || 0) + 1 })

      setWorkers(w.map(worker => ({
        ...worker,
        present_days: attByWorker[worker.id]?.present || 0,
        absent_days: attByWorker[worker.id]?.absent || 0,
        orders_count: ordersByWorker[worker.id] || 0,
      })))
    }
    setLoading(false)
  }

  async function loadContractorDetail(contractorId) {
    if (!contractorId) { setContractorDetail({ workers: [], orders: [], attendance: [] }); return }
    // جلب عمال المقاول
    const { data: cw } = await supabase.from('workers').select('id, name, code, specialty_id, active, work_status, specialties(name)').eq('contractor_id', contractorId).order('name')
    const workersList = cw || []
    const workerIds = workersList.map(w => w.id)

    // جلب الطلبات في الفترة
    let oq = supabase.from('orders').select('id, order_number, order_ref, unit_number, customer_name, status, priority, specialty_id, created_at, start_time, actual_end_time, deadline_time, specialties(name)').eq('contractor_id', contractorId).order('created_at', { ascending: false })
    if (from) oq = oq.gte('created_at', from)
    if (to) oq = oq.lte('created_at', to + 'T23:59:59')
    const { data: co } = await oq
    const ordersList = co || []

    // جلب الحضور في الفترة
    let aq = supabase.from('attendance').select('worker_id, status, attendance_date, confirmed_at').in('worker_id', workerIds.length ? workerIds : ['00000000-0000-0000-0000-000000000000'])
    if (from) aq = aq.gte('attendance_date', from)
    if (to) aq = aq.lte('attendance_date', to)
    const { data: ca } = await aq

    // حساب إحصائيات العمال
    const attByWorker = {}
    ;(ca || []).forEach(a => {
      attByWorker[a.worker_id] = attByWorker[a.worker_id] || { present: 0, absent: 0, total: 0 }
      attByWorker[a.worker_id].total++
      if (a.status === 'present') attByWorker[a.worker_id].present++
      if (a.status === 'absent') attByWorker[a.worker_id].absent++
    })

    const enrichedWorkers = workersList.map(w => ({
      ...w,
      present_days: attByWorker[w.id]?.present || 0,
      absent_days: attByWorker[w.id]?.absent || 0,
      total_attendance_days: attByWorker[w.id]?.total || 0,
    }))

    setContractorDetail({ workers: enrichedWorkers, orders: ordersList, attendance: ca || [] })
  }

  useEffect(() => { loadAll() }, [from, to])

  useEffect(() => {
    if (selectedContractorId && tab === 'contractor_detail') {
      loadContractorDetail(selectedContractorId)
    }
  }, [selectedContractorId, from, to, tab])

  const orderStats = useMemo(() => {
    const counts = {}
    orders.forEach(o => { counts[o.status] = (counts[o.status] || 0) + 1 })
    return counts
  }, [orders])

  const partsGrouped = useMemo(() => {
    function group(rows) {
      const map = {}
      rows.forEach(r => {
        map[r.name] = map[r.name] || { name: r.name, quantity: 0, cost: 0, unit: r.unit }
        map[r.name].quantity += Number(r.quantity || 0)
        map[r.name].cost += Number(r.cost || 0)
      })
      return Object.values(map)
    }
    return {
      spareParts: group(parts.spareParts || []),
      materials: group(parts.materials || []),
    }
  }, [parts])

  function exportExcel() {
    let rows = []
    let filename = 'تقرير'
    if (tab === 'orders') {
      rows = orders.map(o => ({
        'SR NO': refOf(o), 'الوحدة': o.unit_number, 'العميل': o.customer_name,
        'التخصص': o.specialties?.name, 'المقاول': o.contractors?.name, 'الأولوية': o.priority,
        'الحالة': STATUS_LABELS[o.status], 'تاريخ الإنشاء': new Date(o.created_at).toLocaleDateString('ar-EG'),
      }))
      filename = 'تقرير_الطلبات'
    } else if (tab === 'contractors') {
      rows = contractors.map(c => ({
        'المقاول': c.contractor_name, 'إجمالي الطلبات': c.total_orders, 'منتهي': c.completed_orders,
        'متأخر': c.overdue_orders, 'متوقف': c.stopped_orders,
        'متوسط مدة التنفيذ (دقيقة)': c.avg_duration_minutes ? Math.round(c.avg_duration_minutes) : '',
      }))
      filename = 'تقرير_المقاولين'
    } else if (tab === 'workers') {
      rows = workers.map(w => ({
        'العامل': w.name, 'التخصص': w.specialties?.name, 'المقاول': w.contractors?.name,
        'أيام الحضور': w.present_days, 'أيام الغياب': w.absent_days, 'عدد الطلبات المشارك بها': w.orders_count,
      }))
      filename = 'تقرير_العمال'
    } else if (tab === 'specialties') {
      rows = specialties.map(s => ({
        'التخصص': s.specialty_name, 'إجمالي العمال': s.total_workers, 'حاضر': s.present_workers,
        'غائب': s.absent_workers, 'في طلب': s.on_order_workers, 'متاح': s.available_workers,
      }))
      filename = 'تقرير_التخصصات'
    } else if (tab === 'parts') {
      rows = [
        ...partsGrouped.spareParts.map(p => ({ 'النوع': 'قطعة غيار', 'الاسم': p.name, 'الكمية': p.quantity, 'الوحدة': p.unit, 'التكلفة': p.cost })),
        ...partsGrouped.materials.map(p => ({ 'النوع': 'خامة', 'الاسم': p.name, 'الكمية': p.quantity, 'الوحدة': p.unit, 'التكلفة': p.cost })),
      ]
      filename = 'تقرير_قطع_الغيار_والخامات'
    } else if (tab === 'contractor_detail') {
      const cName = allContractors.find(c => c.id === selectedContractorId)?.name || 'مقاول'
      rows = contractorDetail.orders.map(o => ({
        'SR NO': refOf(o), 'الوحدة': o.unit_number, 'العميل': o.customer_name,
        'التخصص': o.specialties?.name, 'الحالة': STATUS_LABELS[o.status],
        'تاريخ الإنشاء': new Date(o.created_at).toLocaleDateString('ar-EG'),
      }))
      filename = `تقرير_${cName}_طلبات`
    } else if (tab === 'ratings') {
      rows = ratings.map(r => ({
        'SR NO': refOf(r.orders), 'الوحدة': r.orders?.unit_number, 'العميل': r.orders?.customer_name,
        'التقييم': r.rating, 'ملاحظات': r.comment || '', 'التاريخ': new Date(r.created_at).toLocaleDateString('ar-EG'),
      }))
      filename = 'تقييمات_العملاء'
    }
    const ws = XLSX.utils.json_to_sheet(rows)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Report')
    XLSX.writeFile(wb, `${filename}.xlsx`)
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>التقارير</h1>
          <p>تعتمد كل التقارير على البيانات المسجلة فعلياً في النظام</p>
        </div>
        <div className="no-print" style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-ghost" onClick={() => window.print()}>طباعة / PDF</button>
          <button className="btn btn-amber" onClick={exportExcel}>تصدير Excel</button>
        </div>
      </div>

      <div className="no-print card card-pad" style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <div className="field" style={{ marginBottom: 0 }}><label>من تاريخ</label><input type="date" value={from} onChange={e => setFrom(e.target.value)} /></div>
          <div className="field" style={{ marginBottom: 0 }}><label>إلى تاريخ</label><input type="date" value={to} onChange={e => setTo(e.target.value)} /></div>
        </div>
      </div>

      <div className="no-print" style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {TABS.map(t => (
            <button key={t.key} className={tab === t.key ? 'btn btn-primary btn-sm' : 'btn btn-ghost btn-sm'} onClick={() => setTab(t.key)}>{t.label}</button>
          ))}
        </div>
        <ChartToggle view={view} setView={setView} />
      </div>

      {loading && <div className="muted">جارِ تحميل التقرير...</div>}

      {tab === 'unpaid' && <UnpaidReport />}

      {!loading && tab === 'orders' && (
        <>
          <div className="stat-grid">
            {Object.keys(STATUS_LABELS).map(s => (
              <div key={s} className="stat-card"><div className="n">{orderStats[s] || 0}</div><div className="l">{STATUS_LABELS[s]}</div></div>
            ))}
          </div>
          {view === 'chart' ? (
            <div className="no-print">
              <OrdersLine orders={orders} />
              <StatusDonut orders={orders} />
              <PriorityBar orders={orders} />
            </div>
          ) : (
            <div className="card"><div className="table-wrap"><table>
              <thead><tr><th>SR NO</th><th>الوحدة</th><th>العميل</th><th>التخصص</th><th>المقاول</th><th>الحالة</th><th>التاريخ</th></tr></thead>
              <tbody>{orders.map(o => (
                <tr key={o.id}><td>{refOf(o)}</td><td>{o.unit_number}</td><td>{o.customer_name}</td><td>{o.specialties?.name}</td><td>{o.contractors?.name || '—'}</td><td>{STATUS_LABELS[o.status]}</td><td>{new Date(o.created_at).toLocaleDateString('ar-EG')}</td></tr>
              ))}</tbody>
            </table></div></div>
          )}
        </>
      )}

      {!loading && tab === 'contractors' && (
        view === 'chart' ? (
          <ContractorsBar contractors={contractors} />
        ) : (
          <div className="card"><div className="table-wrap"><table>
            <thead><tr><th>المقاول</th><th>إجمالي الطلبات</th><th>منتهي</th><th>متأخر</th><th>متوقف</th><th>متوسط مدة التنفيذ</th></tr></thead>
            <tbody>{contractors.map(c => (
              <tr key={c.contractor_id}>
                <td style={{ fontWeight: 600 }}>{c.contractor_name}</td>
                <td>{c.total_orders}</td><td>{c.completed_orders}</td>
                <td style={{ color: c.overdue_orders > 0 ? 'var(--bad)' : 'inherit' }}>{c.overdue_orders}</td>
                <td>{c.stopped_orders}</td>
                <td>{c.avg_duration_minutes ? `${Math.round(c.avg_duration_minutes)} دقيقة` : '—'}</td>
              </tr>
            ))}</tbody>
          </table></div></div>
        )
      )}

      {!loading && tab === 'contractor_detail' && (
        <div>
          <div className="card card-pad" style={{ marginBottom: 16 }}>
            <div style={{ display: 'flex', gap: 20, alignItems: 'flex-end', flexWrap: 'wrap' }}>
              <div className="field" style={{ marginBottom: 0, minWidth: 220 }}>
                <label>اختر المقاول</label>
                <select value={selectedContractorId} onChange={e => setSelectedContractorId(e.target.value)}>
                  <option value="">— اختر مقاولاً —</option>
                  {allContractors.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
              </div>
            </div>
          </div>

          {selectedContractorId && (
            <>
              <div className="stat-grid">
                <div className="stat-card"><div className="n">{contractorDetail.workers.length}</div><div className="l">إجمالي العمال</div></div>
                <div className="stat-card accent-good"><div className="n">{contractorDetail.workers.filter(w => w.active).length}</div><div className="l">عمال نشطين</div></div>
                <div className="stat-card"><div className="n">{contractorDetail.orders.length}</div><div className="l">إجمالي الطلبات</div></div>
                <div className="stat-card accent-good"><div className="n">{contractorDetail.orders.filter(o => o.status === 'completed').length}</div><div className="l">طلبات منجزة</div></div>
                <div className="stat-card accent-bad"><div className="n">{contractorDetail.orders.filter(o => o.status === 'stopped').length}</div><div className="l">طلبات متوقفة</div></div>
              </div>

              {view === 'chart' && (
                <div className="no-print">
                  <ContractorDetailCharts orders={contractorDetail.orders} />
                </div>
              )}

              <div className="card" style={{ marginTop: 16 }}>
                <div className="card-pad" style={{ paddingBottom: 0 }}><b>عمال المقاول</b></div>
                <div className="table-wrap"><table>
                  <thead><tr><th>الاسم</th><th>الكود</th><th>التخصص</th><th>الحالة</th><th>أيام الحضور</th><th>أيام الغياب</th><th>نشط</th></tr></thead>
                  <tbody>
                    {contractorDetail.workers.length === 0 && <tr><td colSpan={7}><div className="empty-state">لا يوجد عمال لهذا المقاول</div></td></tr>}
                    {contractorDetail.workers.map(w => (
                      <tr key={w.id}>
                        <td style={{ fontWeight: 600 }}>{w.name}</td>
                        <td>{w.code || '—'}</td>
                        <td>{w.specialties?.name}</td>
                        <td><span className={`badge badge-capacity-${w.work_status === 'available' ? 'green' : w.work_status === 'busy' ? 'red' : 'amber'}`}>{w.work_status === 'available' ? 'متاح' : w.work_status === 'busy' ? 'مشغول' : w.work_status}</span></td>
                        <td>{w.present_days}</td>
                        <td>{w.absent_days}</td>
                        <td>{w.active ? '✅' : '❌'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table></div>
              </div>

              <div className="card" style={{ marginTop: 16 }}>
                <div className="card-pad" style={{ paddingBottom: 0 }}><b>طلبات المقاول في الفترة المحددة</b></div>
                <div className="table-wrap"><table>
                  <thead><tr><th>SR NO</th><th>الوحدة</th><th>العميل</th><th>التخصص</th><th>الحالة</th><th>التاريخ</th></tr></thead>
                  <tbody>
                    {contractorDetail.orders.length === 0 && <tr><td colSpan={6}><div className="empty-state">لا توجد طلبات في هذه الفترة</div></td></tr>}
                    {contractorDetail.orders.map(o => (
                      <tr key={o.id}>
                        <td>{refOf(o)}</td>
                        <td>{o.unit_number}</td>
                        <td>{o.customer_name}</td>
                        <td>{o.specialties?.name}</td>
                        <td>{STATUS_LABELS[o.status]}</td>
                        <td>{new Date(o.created_at).toLocaleDateString('ar-EG')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table></div>
              </div>
            </>
          )}

          {!selectedContractorId && (
            <div className="card card-pad"><div className="empty-state">اختر مقاولاً لعرض تقريره</div></div>
          )}
        </div>
      )}

      {!loading && tab === 'workers' && (
        view === 'chart' ? (
          <WorkersBar workers={workers} />
        ) : (
          <div className="card"><div className="table-wrap"><table>
            <thead><tr><th>العامل</th><th>التخصص</th><th>المقاول</th><th>أيام الحضور</th><th>أيام الغياب</th><th>عدد الطلبات</th></tr></thead>
            <tbody>{workers.map(w => (
              <tr key={w.id}><td style={{ fontWeight: 600 }}>{w.name}</td><td>{w.specialties?.name}</td><td>{w.contractors?.name}</td><td>{w.present_days}</td><td>{w.absent_days}</td><td>{w.orders_count}</td></tr>
            ))}</tbody>
          </table></div></div>
        )
      )}

      {!loading && tab === 'specialties' && (
        view === 'chart' ? (
          <SpecialtiesBar specialties={specialties} />
        ) : (
          <div className="card"><div className="table-wrap"><table>
            <thead><tr><th>التخصص</th><th>إجمالي العمال</th><th>حاضر</th><th>غائب</th><th>في طلب</th><th>متاح</th></tr></thead>
            <tbody>{specialties.map(s => (
              <tr key={s.specialty_id}><td style={{ fontWeight: 600 }}>{s.specialty_name}</td><td>{s.total_workers}</td><td>{s.present_workers}</td><td>{s.absent_workers}</td><td>{s.on_order_workers}</td><td>{s.available_workers}</td></tr>
            ))}</tbody>
          </table></div></div>
        )
      )}

      {!loading && tab === 'parts' && (
        view === 'chart' ? (
          <div className="no-print">
            <PartsBar spareParts={partsGrouped.spareParts} materials={partsGrouped.materials} />
          </div>
        ) : (
          <div style={{ display: 'grid', gap: 16 }}>
            <div className="card"><div className="card-pad" style={{ paddingBottom: 0 }}><b>قطع الغيار</b></div><div className="table-wrap">
              <table><thead><tr><th>الاسم</th><th>الكمية</th><th>الوحدة</th><th>التكلفة</th></tr></thead>
              <tbody>
                {partsGrouped.spareParts.length === 0 && <tr><td colSpan={4}><div className="empty-state">لا توجد بيانات</div></td></tr>}
                {partsGrouped.spareParts.map(p => <tr key={p.name}><td>{p.name}</td><td>{p.quantity}</td><td>{p.unit}</td><td>{p.cost || '—'}</td></tr>)}
              </tbody></table>
            </div></div>
            <div className="card"><div className="card-pad" style={{ paddingBottom: 0 }}><b>الخامات</b></div><div className="table-wrap">
              <table><thead><tr><th>الاسم</th><th>الكمية</th><th>الوحدة</th><th>التكلفة</th></tr></thead>
              <tbody>
                {partsGrouped.materials.length === 0 && <tr><td colSpan={4}><div className="empty-state">لا توجد بيانات</div></td></tr>}
                {partsGrouped.materials.map(p => <tr key={p.name}><td>{p.name}</td><td>{p.quantity}</td><td>{p.unit}</td><td>{p.cost || '—'}</td></tr>)}
              </tbody></table>
            </div></div>
          </div>
        )
      )}
      {!loading && tab === 'ratings' && (
        <>
          <div className="stat-grid">
            <div className="stat-card accent-amber">
              <div className="n">{ratings.length ? (ratings.reduce((a, r) => a + r.rating, 0) / ratings.length).toFixed(1) : '—'}</div>
              <div className="l">متوسط التقييم من 5</div>
            </div>
            <div className="stat-card"><div className="n">{ratings.length}</div><div className="l">إجمالي التقييمات</div></div>
            <div className="stat-card accent-good"><div className="n">{ratings.filter(r => r.rating >= 4).length}</div><div className="l">تقييمات إيجابية (4-5)</div></div>
            <div className="stat-card accent-bad"><div className="n">{ratings.filter(r => r.rating <= 2).length}</div><div className="l">تقييمات سلبية (1-2)</div></div>
          </div>
          {view === 'chart' ? (
            <div className="no-print">
              <RatingsDonut ratings={ratings} />
            </div>
          ) : (
            <div className="card"><div className="table-wrap"><table>
              <thead><tr><th>SR NO</th><th>الوحدة</th><th>العميل</th><th>التقييم</th><th>ملاحظات</th><th>التاريخ</th></tr></thead>
              <tbody>
                {ratings.length === 0 && <tr><td colSpan={6}><div className="empty-state">لا توجد تقييمات بعد</div></td></tr>}
                {ratings.map(r => (
                  <tr key={r.id}>
                    <td>{refOf(r.orders)}</td><td>{r.orders?.unit_number}</td><td>{r.orders?.customer_name}</td>
                    <td style={{ color: 'var(--amber)' }}>{'★'.repeat(r.rating)}{'☆'.repeat(5 - r.rating)}</td>
                    <td className="muted">{r.comment || '—'}</td>
                    <td className="muted">{new Date(r.created_at).toLocaleDateString('ar-EG')}</td>
                  </tr>
                ))}
              </tbody>
            </table></div></div>
          )}
        </>
      )}
    </div>
  )
}
