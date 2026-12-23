import React, { useEffect, useMemo, useState } from 'react'
import ExecutionFollowups from '../components/ExecutionFollowups'
import { Link, Navigate } from 'react-router-dom'
import {
  ResponsiveContainer, BarChart, Bar, AreaChart, Area, XAxis, YAxis, CartesianGrid,
  Tooltip, Legend, PieChart, Pie, Cell,
} from 'recharts'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import { StageBadge, CapacityGauge, capacityColor } from '../components/Badges'
import { STAGE_LABELS, STAGE_OWNER, CUSTOMER_TYPES, rolesOf } from '../lib/roles'
import { refOf } from '../lib/orderRef'

const C = { brand: '#1b4b5a', amber: '#e8871e', good: '#1e8e5a', bad: '#d0453a', info: '#2563a8', grey: '#8a94a6', purple: '#7d5ba6' }
const STAGE_COLOR = {
  new: C.info, assigned: '#2b4fb0', working_diagnosis: C.purple, working_client: '#a063b8',
  collecting_cost: C.amber, compensation_approval: C.bad, ready: '#2a9d8f', execution: C.brand,
  verifying: '#5b8c2a', closed: C.good, cancelled: C.grey,
}
const OPEN_STAGES = Object.keys(STAGE_LABELS).filter(k => k !== 'closed' && k !== 'cancelled')
const PERIODS = [[7, 'آخر 7 أيام'], [30, 'آخر 30 يوم'], [90, 'آخر 90 يوم'], [0, 'الكل']]
const PAY_SHORT = { paid: 'مدفوع', unpaid: 'غير مدفوع', unpaid_pending: 'غير مدفوع — مستني الموافقة', compensation_pending: 'Compensation — مستني الموافقة', compensation_approved: 'Compensation — معتمد' }
const PRIORITY_LABEL = { '1': 'أولوية 1 (عاجل)', '2': 'أولوية 2', '3': 'أولوية 3' }
const WORKER_STATUS = { available: 'متاح', busy: 'مشغول', waiting: 'منتظر', unavailable: 'غير متاح' }
const WORKER_COLOR = { available: C.good, busy: C.amber, waiting: C.info, unavailable: C.grey }
const DAY = 86400000

const tip = { direction: 'rtl', fontFamily: 'inherit', fontSize: 13, borderRadius: 8, border: '1px solid var(--line)' }
const legend = v => <span style={{ color: 'var(--ink)', fontSize: 12.5 }}>{v}</span>
const dayKey = d => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}` }
const money = n => Math.round(n || 0).toLocaleString('ar-EG')
const fmtDur = ms => {
  if (!isFinite(ms) || ms <= 0) return '—'
  const h = ms / 3600000
  return h < 48 ? `${Math.round(h)} ساعة` : `${(h / 24).toFixed(1)} يوم`
}
const costOf = o => Number(o.final_price ?? o.estimated_cost ?? 0) || 0

function Card({ title, sub, children, empty, height = 260, wide }) {
  return (
    <div className={'card card-pad dash-card' + (wide ? ' wide' : '')}>
      <div className="section-title" style={{ marginTop: 0, marginBottom: sub ? 2 : 10 }}>{title}</div>
      {sub && <div className="muted" style={{ fontSize: 12, marginBottom: 10 }}>{sub}</div>}
      {empty ? <div className="empty-state" style={{ padding: '28px 0' }}>لا توجد بيانات كفاية</div> : (
        <div dir="ltr" style={{ width: '100%' }}>
          <ResponsiveContainer width="100%" height={height}>{children}</ResponsiveContainer>
        </div>
      )}
    </div>
  )
}

function Kpi({ n, l, sub, tone }) {
  return (
    <div className={'stat-card' + (tone ? ' accent-' + tone : '')}>
      <div className="n">{n}</div>
      <div className="l">{l}</div>
      {sub && <div className="muted" style={{ fontSize: 11, marginTop: 4 }}>{sub}</div>}
    </div>
  )
}

function Donut({ data, unit = 'طلب' }) {
  return (
    <PieChart>
      <Pie isAnimationActive={false} data={data} dataKey="value" nameKey="name" innerRadius={50} outerRadius={85} paddingAngle={2}>
        {data.map((d, i) => <Cell key={i} fill={d.fill} />)}
      </Pie>
      <Tooltip formatter={v => [v + ' ' + unit]} contentStyle={tip} />
      <Legend formatter={legend} />
    </PieChart>
  )
}

export default function Dashboard() {
  const { profile } = useAuth()
  if (profile?.role === 'zone_owner') return <Navigate to="/zone" replace />
  return <DashboardInner />
}

function DashboardInner() {
  const { profile } = useAuth()
  const role = profile?.role
  const [orders, setOrders] = useState([])
  const [capacity, setCapacity] = useState([])
  const [workers, setWorkers] = useState([])
  const [attToday, setAttToday] = useState([])
  const [ratings, setRatings] = useState([])
  const [period, setPeriod] = useState(30)
  const [loading, setLoading] = useState(true)

  async function load() {
    setLoading(true)
    const today = dayKey(new Date())
    const [o, cap, w, at, rt] = await Promise.all([
      supabase.from('orders').select('id, order_number, order_ref, unit_number, customer_name, stage, status, priority, created_at, updated_at, closed_at, sla_due_at, specialty_id, contractor_id, payment_status, customer_type, done_in_inspection, estimated_cost, final_price, specialties(name), contractors(name)').order('created_at', { ascending: false }).limit(5000),
      supabase.from('specialty_capacity').select('*'),
      supabase.from('workers').select('id, active, work_status'),
      supabase.from('attendance').select('worker_id, status').eq('attendance_date', today),
      supabase.from('order_ratings').select('rating, created_at'),
    ])
    setOrders(o.data || [])
    setCapacity(cap.data || [])
    setWorkers(w.data || [])
    setAttToday(at.data || [])
    setRatings(rt.data || [])
    setLoading(false)
  }
  useEffect(() => { load() }, [])

  const d = useMemo(() => {
    const now = Date.now()
    const since = period ? now - period * DAY : 0
    const inP = orders.filter(o => !since || new Date(o.created_at).getTime() >= since)
    const open = orders.filter(o => OPEN_STAGES.includes(o.stage))
    const closedAt = o => new Date(o.closed_at || o.updated_at || o.created_at).getTime()
    const closedP = orders.filter(o => o.stage === 'closed' && (!since || closedAt(o) >= since))
    const overdue = open.filter(o => o.status === 'overdue' || (o.sla_due_at && new Date(o.sla_due_at).getTime() < now))
    const mine = open.filter(o => rolesOf(role).includes(STAGE_OWNER[o.stage]))

    const durs = closedP.map(o => closedAt(o) - new Date(o.created_at).getTime()).filter(x => x > 0)
    const avgClose = durs.length ? durs.reduce((a, b) => a + b, 0) / durs.length : 0
    const withSla = closedP.filter(o => o.sla_due_at)
    const onTime = withSla.filter(o => closedAt(o) <= new Date(o.sla_due_at).getTime())
    const slaPct = withSla.length ? Math.round((onTime.length / withSla.length) * 100) : null
    const avgRating = ratings.length ? ratings.reduce((a, r) => a + r.rating, 0) / ratings.length : 0
    const unpaidOpen = orders.filter(o => ['unpaid', 'unpaid_pending'].includes(o.payment_status) && ['ready', 'execution', 'verifying', 'closed', 'compensation_approval'].includes(o.stage))

    // timeline
    const days = period || 60
    const tl = []
    const cIdx = {}
    for (let i = days - 1; i >= 0; i--) {
      const k = dayKey(now - i * DAY)
      cIdx[k] = tl.length
      tl.push({ key: k, name: new Date(now - i * DAY).toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' }), جديد: 0, اتقفل: 0 })
    }
    orders.forEach(o => {
      const a = cIdx[dayKey(o.created_at)]; if (a !== undefined) tl[a].جديد++
      if (o.stage === 'closed') { const b = cIdx[dayKey(closedAt(o))]; if (b !== undefined) tl[b].اتقفل++ }
    })

    const stageData = OPEN_STAGES.map(k => ({ name: STAGE_LABELS[k], value: open.filter(o => o.stage === k).length, fill: STAGE_COLOR[k] })).filter(x => x.value)

    const bySpec = {}
    inP.forEach(o => {
      const n = o.specialties?.name || 'بدون تخصص'
      bySpec[n] = bySpec[n] || { name: n, مفتوح: 0, مقفول: 0, ملغي: 0, cost: 0 }
      if (o.stage === 'closed') bySpec[n].مقفول++
      else if (o.stage === 'cancelled') bySpec[n].ملغي++
      else bySpec[n].مفتوح++
      bySpec[n].cost += costOf(o)
    })
    const specData = Object.values(bySpec).sort((a, b) => (b.مفتوح + b.مقفول + b.ملغي) - (a.مفتوح + a.مقفول + a.ملغي)).slice(0, 8)
    const costData = Object.values(bySpec).filter(x => x.cost > 0).sort((a, b) => b.cost - a.cost).slice(0, 8).map(x => ({ name: x.name, التكلفة: Math.round(x.cost) }))

    const byCon = {}
    inP.forEach(o => {
      const n = o.contractors?.name || 'غير مسند'
      byCon[n] = byCon[n] || { name: n, مفتوح: 0, مقفول: 0, ملغي: 0 }
      byCon[n][o.stage === 'closed' ? 'مقفول' : o.stage === 'cancelled' ? 'ملغي' : 'مفتوح']++
    })
    const conData = Object.values(byCon)

    const payMap = {}
    inP.filter(o => o.payment_status !== 'not_required' && !['new', 'assigned', 'working_diagnosis', 'working_client', 'cancelled'].includes(o.stage)).forEach(o => {
      const k = o.payment_status || 'unpaid'; payMap[k] = (payMap[k] || 0) + 1
    })
    const payColor = { paid: C.good, unpaid: C.bad, unpaid_pending: C.amber, compensation_pending: C.amber, compensation_approved: C.info }
    const payData = Object.entries(payMap).map(([k, v]) => ({ name: PAY_SHORT[k] || k, value: v, fill: payColor[k] || C.grey }))

    const cust = { owner: 0, tenant: 0, none: 0 }
    inP.forEach(o => { cust[o.customer_type || 'none']++ })
    const custData = [
      { name: CUSTOMER_TYPES.owner, value: cust.owner, fill: C.brand },
      { name: CUSTOMER_TYPES.tenant, value: cust.tenant, fill: C.amber },
      { name: 'غير محدد', value: cust.none, fill: C.grey },
    ].filter(x => x.value)

    const insp = inP.filter(o => o.done_in_inspection).length
    const prio = ['1', '2', '3'].map(p => ({ name: PRIORITY_LABEL[p], value: inP.filter(o => String(o.priority) === p).length, fill: p === '1' ? C.bad : p === '2' ? C.amber : C.info }))

    const age = o => now - new Date(o.created_at).getTime()
    const aging = [
      { name: 'أقل من يوم', value: open.filter(o => age(o) < DAY).length, fill: C.good },
      { name: '1–3 أيام', value: open.filter(o => age(o) >= DAY && age(o) < 3 * DAY).length, fill: C.info },
      { name: '3–7 أيام', value: open.filter(o => age(o) >= 3 * DAY && age(o) < 7 * DAY).length, fill: C.amber },
      { name: 'أكتر من 7 أيام', value: open.filter(o => age(o) >= 7 * DAY).length, fill: C.bad },
    ]
    const oldest = [...open].sort((a, b) => new Date(a.created_at) - new Date(b.created_at)).slice(0, 6)

    const units = {}
    inP.forEach(o => { if (o.unit_number) units[o.unit_number] = (units[o.unit_number] || 0) + 1 })
    const topUnits = Object.entries(units).filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]).slice(0, 6)

    const ws = {}
    workers.filter(w => w.active).forEach(w => { ws[w.work_status] = (ws[w.work_status] || 0) + 1 })
    const wData = Object.entries(ws).map(([k, v]) => ({ name: WORKER_STATUS[k] || k, value: v, fill: WORKER_COLOR[k] || C.grey }))
    const att = { present: 0, absent: 0 }
    attToday.forEach(a => { if (a.status in att) att[a.status]++ })
    const activeW = workers.filter(w => w.active).length
    const attData = [
      { name: 'حاضر', value: att.present, fill: C.good },
      { name: 'غايب', value: att.absent, fill: C.bad },
      { name: 'لم يُسجل', value: Math.max(0, activeW - att.present - att.absent), fill: C.grey },
    ].filter(x => x.value)

    const rDist = [1, 2, 3, 4, 5].map(n => ({ name: '★'.repeat(n), value: ratings.filter(r => r.rating === n).length, fill: n >= 4 ? C.good : n === 3 ? C.amber : C.bad }))

    return { inP, open, closedP, overdue, mine, avgClose, slaPct, withSla, avgRating, unpaidOpen, tl, stageData, specData, costData, conData, payData, custData, insp, prio, aging, oldest, topUnits, wData, attData, rDist, totalCost: inP.reduce((a, o) => a + costOf(o), 0) }
  }, [orders, workers, attToday, ratings, period, role])

  const lowCapacity = capacity.filter(c => capacityColor(c.available_workers) !== 'green')
  const recent = orders.slice(0, 6)

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>لوحة التحكم</h1>
          <p>نظرة شاملة على الطلبات والمراحل والعمالة والتكلفة والتقييمات</p>
        </div>
        <div style={{ display: 'flex', gap: 4, background: 'var(--bg)', borderRadius: 8, padding: 4, flexWrap: 'wrap' }}>
          {PERIODS.map(([v, l]) => (
            <button key={v} className={'btn btn-sm ' + (period === v ? 'btn-primary' : 'btn-ghost')} style={{ margin: 0 }} onClick={() => setPeriod(v)}>{l}</button>
          ))}
        </div>
      </div>

      {['provider_dispatcher', 'admin'].includes(role) && <ExecutionFollowups />}

      {!loading && lowCapacity.length > 0 && (
        <div className="alert alert-amber">
          ⚠️ تنبيه طاقة استيعابية: {lowCapacity.map(c => `${c.specialty_name} (${c.available_workers} متاح)`).join(' — ')}
        </div>
      )}
      {!loading && d.mine.length > 0 && (
        <div className="alert alert-amber">
          🔔 عندك {d.mine.length} طلب مستني دورك — <Link to="/orders">افتح الطلبات</Link>
        </div>
      )}

      <div className="stat-grid dash-kpis">
        <Kpi n={d.open.length} l="طلبات مفتوحة دلوقتي" tone="brand" />
        <Kpi n={d.overdue.length} l="متأخرة عن الـ SLA" tone="bad" sub={d.open.length ? `${Math.round((d.overdue.length / d.open.length) * 100)}% من المفتوح` : ''} />
        <Kpi n={d.inP.length} l="طلبات جديدة في الفترة" />
        <Kpi n={d.closedP.length} l="اتقفلت في الفترة" tone="good" />
        <Kpi n={fmtDur(d.avgClose)} l="متوسط زمن الإغلاق" />
        <Kpi n={d.slaPct === null ? '—' : d.slaPct + '%'} l="الالتزام بالـ SLA" tone={d.slaPct !== null && d.slaPct < 80 ? 'bad' : 'good'} sub={d.withSla.length ? `من ${d.withSla.length} طلب مقفول` : ''} />
        <Kpi n={ratings.length ? d.avgRating.toFixed(1) + ' ★' : '—'} l="متوسط تقييم العملاء" sub={ratings.length ? `${ratings.length} تقييم` : ''} />
        <Kpi n={money(d.totalCost)} l="التكلفة (ج.م) في الفترة" tone="amber" sub={d.unpaidOpen.length ? `${d.unpaidOpen.length} طلب غير مدفوع` : ''} />
      </div>

      <div className="dash-grid">
        <Card wide title="حركة الطلبات (جديد مقابل اتقفل)" sub={period ? `آخر ${period} يوم` : 'آخر 60 يوم'} empty={!d.tl.some(x => x.جديد || x.اتقفل)}>
          <AreaChart data={d.tl}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
            <XAxis dataKey="name" tick={{ fontSize: 11 }} interval="preserveStartEnd" />
            <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
            <Tooltip contentStyle={tip} />
            <Legend formatter={legend} />
            <Area isAnimationActive={false} type="monotone" dataKey="جديد" stroke={C.info} fill={C.info} fillOpacity={0.18} strokeWidth={2} />
            <Area isAnimationActive={false} type="monotone" dataKey="اتقفل" stroke={C.good} fill={C.good} fillOpacity={0.18} strokeWidth={2} />
          </AreaChart>
        </Card>

        <Card title="الطلبات المفتوحة في كل مرحلة" sub="فين الطلبات واقفة دلوقتي" empty={!d.stageData.length} height={Math.max(220, d.stageData.length * 34)}>
          <BarChart data={d.stageData} layout="vertical" margin={{ left: 10 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" horizontal={false} />
            <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
            <YAxis type="category" dataKey="name" width={175} tick={{ fontSize: 11 }} />
            <Tooltip formatter={v => [v + ' طلب']} contentStyle={tip} />
            <Bar isAnimationActive={false} dataKey="value" name="الطلبات" radius={[0, 6, 6, 0]}>{d.stageData.map((x, i) => <Cell key={i} fill={x.fill} />)}</Bar>
          </BarChart>
        </Card>

        <Card title="عمر الطلبات المفتوحة" sub="بقالها قد إيه مفتوحة" empty={!d.open.length}>
          <BarChart data={d.aging}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
            <XAxis dataKey="name" tick={{ fontSize: 11 }} />
            <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
            <Tooltip formatter={v => [v + ' طلب']} contentStyle={tip} />
            <Bar isAnimationActive={false} dataKey="value" name="الطلبات" radius={[6, 6, 0, 0]}>{d.aging.map((x, i) => <Cell key={i} fill={x.fill} />)}</Bar>
          </BarChart>
        </Card>

        <Card title="الطلبات حسب التخصص" empty={!d.specData.length}>
          <BarChart data={d.specData}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
            <XAxis dataKey="name" tick={{ fontSize: 11 }} interval={0} angle={-15} textAnchor="end" height={50} />
            <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
            <Tooltip contentStyle={tip} />
            <Legend formatter={legend} />
            <Bar isAnimationActive={false} dataKey="مفتوح" stackId="a" fill={C.info} />
            <Bar isAnimationActive={false} dataKey="مقفول" stackId="a" fill={C.good} />
            <Bar isAnimationActive={false} dataKey="ملغي" stackId="a" fill={C.grey} radius={[6, 6, 0, 0]} />
          </BarChart>
        </Card>

        <Card title="التكلفة حسب التخصص (ج.م)" sub="التكلفة النهائية لو اتحددت، وإلا التقديرية" empty={!d.costData.length}>
          <BarChart data={d.costData}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
            <XAxis dataKey="name" tick={{ fontSize: 11 }} interval={0} angle={-15} textAnchor="end" height={50} />
            <YAxis tick={{ fontSize: 11 }} />
            <Tooltip formatter={v => [money(v) + ' ج.م']} contentStyle={tip} />
            <Bar isAnimationActive={false} dataKey="التكلفة" fill={C.amber} radius={[6, 6, 0, 0]} />
          </BarChart>
        </Card>

        {d.conData.length > 1 && (
          <Card title="الطلبات حسب المقاول" empty={!d.conData.length}>
            <BarChart data={d.conData}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
              <XAxis dataKey="name" tick={{ fontSize: 11 }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
              <Tooltip contentStyle={tip} />
              <Legend formatter={legend} />
              <Bar isAnimationActive={false} dataKey="مفتوح" stackId="a" fill={C.info} />
              <Bar isAnimationActive={false} dataKey="مقفول" stackId="a" fill={C.good} />
              <Bar isAnimationActive={false} dataKey="ملغي" stackId="a" fill={C.grey} radius={[6, 6, 0, 0]} />
            </BarChart>
          </Card>
        )}

        <Card title="حالة الدفع" sub="للطلبات اللي عدّت مرحلة تحصيل التكلفة" empty={!d.payData.length}>
          <Donut data={d.payData} />
        </Card>

        <Card title="مالك ولا مستأجر" sub={d.insp ? `${d.insp} طلب اتحل أثناء المعاينة` : undefined} empty={!d.custData.length}>
          <Donut data={d.custData} />
        </Card>

        <Card title="الأولويات" empty={!d.inP.length}>
          <BarChart data={d.prio}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
            <XAxis dataKey="name" tick={{ fontSize: 11 }} />
            <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
            <Tooltip formatter={v => [v + ' طلب']} contentStyle={tip} />
            <Bar isAnimationActive={false} dataKey="value" name="الطلبات" radius={[6, 6, 0, 0]}>{d.prio.map((x, i) => <Cell key={i} fill={x.fill} />)}</Bar>
          </BarChart>
        </Card>

        <Card title="حالة العمال" sub="العمال النشطين دلوقتي" empty={!d.wData.length}>
          <Donut data={d.wData} unit="عامل" />
        </Card>

        <Card title="حضور النهاردة" empty={!d.attData.length}>
          <Donut data={d.attData} unit="عامل" />
        </Card>

        <Card title="توزيع تقييمات العملاء" sub={ratings.length ? `المتوسط ${d.avgRating.toFixed(1)} من 5` : undefined} empty={!ratings.length}>
          <BarChart data={d.rDist}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
            <XAxis dataKey="name" tick={{ fontSize: 12 }} />
            <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
            <Tooltip formatter={v => [v + ' تقييم']} contentStyle={tip} />
            <Bar isAnimationActive={false} dataKey="value" name="التقييمات" radius={[6, 6, 0, 0]}>{d.rDist.map((x, i) => <Cell key={i} fill={x.fill} />)}</Bar>
          </BarChart>
        </Card>
      </div>

      <div className="dash-grid" style={{ marginTop: 16 }}>
        <div className="card card-pad dash-card wide">
          <div className="section-title" style={{ marginTop: 0 }}>أقدم الطلبات المفتوحة</div>
          {d.oldest.length === 0 ? <div className="empty-state">لا توجد طلبات مفتوحة</div> : (
            <div className="table-wrap">
              <table>
                <thead><tr><th>SR NO</th><th>الوحدة</th><th>التخصص</th><th>المرحلة</th><th>بقالها</th><th>الـ SLA</th></tr></thead>
                <tbody>
                  {d.oldest.map(o => {
                    const late = o.sla_due_at && new Date(o.sla_due_at).getTime() < Date.now()
                    return (
                      <tr key={o.id} className="row-link">
                        <td><Link to={`/orders/${o.id}`}>{refOf(o)}</Link></td>
                        <td>{o.unit_number}</td>
                        <td>{o.specialties?.name || '—'}</td>
                        <td><StageBadge stage={o.stage} status={o.status} /></td>
                        <td>{fmtDur(Date.now() - new Date(o.created_at).getTime())}</td>
                        <td style={{ color: late ? 'var(--bad)' : 'inherit', fontWeight: late ? 700 : 400 }}>{o.sla_due_at ? (late ? 'متأخر' : 'في الميعاد') : '—'}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card card-pad dash-card">
          <div className="section-title" style={{ marginTop: 0 }}>وحدات تكرر عليها الطلب</div>
          {d.topUnits.length === 0 ? <div className="empty-state">مفيش وحدة اتكررت في الفترة</div> : d.topUnits.map(([u, n]) => (
            <div key={u} className="sp-kv"><span style={{ fontWeight: 600 }}>وحدة {u}</span><span>{n} طلب</span></div>
          ))}
          <div style={{ marginTop: 10 }}><Link to="/units">سجل الوحدات ←</Link></div>
        </div>

        <div className="card card-pad dash-card wide">
          <div className="section-title" style={{ marginTop: 0 }}>أحدث الطلبات</div>
          {recent.length === 0 ? <div className="empty-state">لا توجد طلبات بعد</div> : (
            <div className="table-wrap">
              <table>
                <thead><tr><th>SR NO</th><th>الوحدة</th><th>العميل</th><th>التخصص</th><th>المرحلة</th></tr></thead>
                <tbody>
                  {recent.map(o => (
                    <tr key={o.id} className="row-link">
                      <td><Link to={`/orders/${o.id}`}>{refOf(o)}</Link></td>
                      <td>{o.unit_number}</td>
                      <td>{o.customer_name}</td>
                      <td>{o.specialties?.name}</td>
                      <td><StageBadge stage={o.stage} status={o.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card card-pad dash-card">
          <div className="section-title" style={{ marginTop: 0 }}>الطاقة الاستيعابية للتخصصات</div>
          {capacity.length === 0 && <div className="empty-state">لا توجد بيانات</div>}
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
