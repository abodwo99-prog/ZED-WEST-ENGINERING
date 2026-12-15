import React from 'react'
import {
  ResponsiveContainer, BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid,
  Tooltip, Legend, PieChart, Pie, Cell,
} from 'recharts'
import { STATUS_LABELS } from './Badges'

const C = {
  brand: '#1b4b5a',
  amber: '#e8871e',
  good: '#1e8e5a',
  bad: '#d0453a',
  info: '#2563a8',
  sunken: '#8a94a6',
  extra: '#7d5ba6',
}

const STATUS_COLORS = {
  new: C.info,
  assigned: C.brand,
  scheduled: '#2b4fb0',
  awaiting_workers: C.amber,
  in_progress: C.extra,
  stopped: C.bad,
  completed: C.good,
  overdue: C.sunken,
}

export function ChartToggle({ view, setView }) {
  return (
    <div className="no-print" style={{ display: 'flex', gap: 4, background: 'var(--bg)', borderRadius: 8, padding: 4 }}>
      <button
        className={'btn btn-sm ' + (view === 'table' ? 'btn-primary' : 'btn-ghost')}
        style={{ margin: 0 }}
        onClick={() => setView('table')}
      >جدول</button>
      <button
        className={'btn btn-sm ' + (view === 'chart' ? 'btn-primary' : 'btn-ghost')}
        style={{ margin: 0 }}
        onClick={() => setView('chart')}
      >شارت</button>
    </div>
  )
}

function ChartCard({ title, children, height = 280 }) {
  return (
    <div className="card card-pad" style={{ marginTop: 16 }}>
      <div className="section-title" style={{ marginTop: 0 }}>{title}</div>
      <div dir="ltr" style={{ width: '100%' }}>
        <ResponsiveContainer width="100%" height={height}>
          {children}
        </ResponsiveContainer>
      </div>
    </div>
  )
}

const tooltipStyle = {
  direction: 'rtl',
  fontFamily: 'inherit',
  fontSize: 13,
  borderRadius: 8,
  border: '1px solid var(--line)',
}

export function StatusDonut({ orders }) {
  const counts = {}
  orders.forEach(o => { counts[o.status] = (counts[o.status] || 0) + 1 })
  const data = Object.entries(counts).map(([key, value]) => ({
    name: STATUS_LABELS[key] || key,
    value,
    fill: STATUS_COLORS[key] || C.sunken,
  }))
  if (data.length === 0) return null
  return (
    <ChartCard title="توزيع الطلبات حسب الحالة">
      <PieChart>
        <Pie data={data} dataKey="value" nameKey="name" innerRadius={55} outerRadius={95} paddingAngle={2}>
          {data.map((d, i) => <Cell key={i} fill={d.fill} />)}
        </Pie>
        <Tooltip formatter={v => [v + ' طلب']} contentStyle={tooltipStyle} />
        <Legend formatter={value => <span style={{ color: 'var(--ink)', fontSize: 13 }}>{value}</span>} />
      </PieChart>
    </ChartCard>
  )
}

export function PriorityBar({ orders }) {
  const count = p => orders.filter(o => String(o.priority) === p).length
  const data = [
    { name: 'أولوية 1', value: count('1'), fill: C.bad },
    { name: 'أولوية 2', value: count('2'), fill: C.amber },
    { name: 'أولوية 3', value: count('3'), fill: C.info },
  ]
  return (
    <ChartCard title="الطلبات حسب الأولوية">
      <BarChart data={data}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
        <XAxis dataKey="name" tick={{ fontSize: 12 }} />
        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
        <Tooltip formatter={v => [v + ' طلب']} contentStyle={tooltipStyle} />
        <Bar dataKey="value" name="الطلبات" radius={[6, 6, 0, 0]}>
          {data.map((d, i) => <Cell key={i} fill={d.fill} />)}
        </Bar>
      </BarChart>
    </ChartCard>
  )
}

export function OrdersLine({ orders }) {
  const byDay = {}
  orders.forEach(o => {
    const key = String(o.created_at || '').slice(0, 10)
    if (!key) return
    byDay[key] = byDay[key] || { date: key, count: 0 }
    byDay[key].count++
  })
  const data = Object.values(byDay)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map(d => ({ name: new Date(d.date).toLocaleDateString('ar-EG'), count: d.count }))
  if (data.length === 0) return null
  return (
    <ChartCard title="الطلبات على الأيام (التطور الزمني)">
      <LineChart data={data}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
        <XAxis dataKey="name" tick={{ fontSize: 11 }} interval="preserveStartEnd" />
        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
        <Tooltip formatter={v => [v + ' طلب']} contentStyle={tooltipStyle} />
        <Line type="monotone" dataKey="count" name="الطلبات" stroke={C.brand} strokeWidth={2.5} dot={{ r: 3 }} />
      </LineChart>
    </ChartCard>
  )
}

export function ContractorsBar({ contractors }) {
  const data = contractors.map(c => ({
    name: c.contractor_name || '—',
    منتهي: c.completed_orders || 0,
    متأخر: c.overdue_orders || 0,
    متوقف: c.stopped_orders || 0,
    أخرى: Math.max(0, (c.total_orders || 0) - (c.completed_orders || 0) - (c.overdue_orders || 0) - (c.stopped_orders || 0)),
  }))
  if (data.length === 0) return null
  return (
    <ChartCard title="طلبات كل مقاول (مقسمة حسب النتيجة)">
      <BarChart data={data}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
        <XAxis dataKey="name" tick={{ fontSize: 11 }} interval={0} angle={-20} textAnchor="end" height={55} />
        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
        <Tooltip contentStyle={tooltipStyle} />
        <Legend formatter={value => <span style={{ color: 'var(--ink)', fontSize: 13 }}>{value}</span>} />
        <Bar dataKey="منتهي" stackId="a" fill={C.good} radius={[0, 0, 0, 0]} />
        <Bar dataKey="متأخر" stackId="a" fill={C.sunken} />
        <Bar dataKey="متوقف" stackId="a" fill={C.bad} />
        <Bar dataKey="أخرى" stackId="a" fill={C.info} radius={[6, 6, 0, 0]} />
      </BarChart>
    </ChartCard>
  )
}

export function WorkersBar({ workers }) {
  const data = workers.map(w => ({
    name: w.name || '—',
    'حضور': w.present_days || 0,
    'غياب': w.absent_days || 0,
    'طلبات': w.orders_count || 0,
  }))
  if (data.length === 0) return null
  return (
    <ChartCard title="حضور وغياب ومشاركة العمال">
      <BarChart data={data}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
        <XAxis dataKey="name" tick={{ fontSize: 11 }} interval={0} angle={-25} textAnchor="end" height={60} />
        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
        <Tooltip contentStyle={tooltipStyle} />
        <Legend formatter={value => <span style={{ color: 'var(--ink)', fontSize: 13 }}>{value}</span>} />
        <Bar dataKey="حضور" fill={C.good} radius={[4, 4, 0, 0]} />
        <Bar dataKey="غياب" fill={C.bad} radius={[4, 4, 0, 0]} />
        <Bar dataKey="طلبات" fill={C.info} radius={[4, 4, 0, 0]} />
      </BarChart>
    </ChartCard>
  )
}

export function SpecialtiesBar({ specialties }) {
  const data = specialties.map(s => ({
    name: s.specialty_name || '—',
    'في طلب': s.on_order_workers || 0,
    'متاح': s.available_workers || 0,
    ...(s.absent_workers ? { 'غائب': s.absent_workers || 0 } : {}),
  }))
  if (data.length === 0) return null
  return (
    <ChartCard title="العمال حسب التخصص (متاح / في طلب / غائب)">
      <BarChart data={data}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
        <XAxis dataKey="name" tick={{ fontSize: 11 }} interval={0} angle={-20} textAnchor="end" height={55} />
        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
        <Tooltip contentStyle={tooltipStyle} />
        <Legend formatter={value => <span style={{ color: 'var(--ink)', fontSize: 13 }}>{value}</span>} />
        <Bar dataKey="متاح" stackId="a" fill={C.good} radius={[0, 0, 0, 0]} />
        <Bar dataKey="في طلب" stackId="a" fill={C.amber} />
        <Bar dataKey="غائب" stackId="a" fill={C.bad} radius={[6, 6, 0, 0]} />
      </BarChart>
    </ChartCard>
  )
}

export function PartsBar({ spareParts, materials }) {
  const names = new Set([...spareParts.map(p => p.name), ...materials.map(p => p.name)])
  const data = [...names].map(name => ({
    name,
    'قطع غيار': spareParts.find(p => p.name === name)?.cost || 0,
    'خامات': materials.find(p => p.name === name)?.cost || 0,
  }))
  if (data.length === 0) return null
  return (
    <ChartCard title="قيمة قطع الغيار والخامات بالجنيه">
      <BarChart data={data}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
        <XAxis dataKey="name" tick={{ fontSize: 11 }} interval={0} angle={-25} textAnchor="end" height={65} />
        <YAxis tick={{ fontSize: 11 }} />
        <Tooltip contentStyle={tooltipStyle} />
        <Legend formatter={value => <span style={{ color: 'var(--ink)', fontSize: 13 }}>{value}</span>} />
        <Bar dataKey="قطع غيار" fill={C.amber} radius={[4, 4, 0, 0]} />
        <Bar dataKey="خامات" fill={C.brand} radius={[4, 4, 0, 0]} />
      </BarChart>
    </ChartCard>
  )
}

export function RatingsDonut({ ratings }) {
  const dist = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }
  ratings.forEach(r => { dist[r.rating] = (dist[r.rating] || 0) + 1 })
  const data = [5, 4, 3, 2, 1].map(s => ({
    name: s + ' ★',
    value: dist[s],
    fill: s >= 4 ? C.good : s === 3 ? C.amber : C.bad,
  })).filter(d => d.value > 0)
  if (data.length === 0) return null
  return (
    <ChartCard title="توزيع تقييمات العملاء">
      <PieChart>
        <Pie data={data} dataKey="value" nameKey="name" innerRadius={55} outerRadius={95} paddingAngle={2}>
          {data.map((d, i) => <Cell key={i} fill={d.fill} />)}
        </Pie>
        <Tooltip formatter={v => [v + ' تقييم']} contentStyle={tooltipStyle} />
        <Legend formatter={value => <span style={{ color: 'var(--ink)', fontSize: 13 }}>{value}</span>} />
      </PieChart>
    </ChartCard>
  )
}

export function ContractorDetailCharts({ orders }) {
  const counts = {}
  orders.forEach(o => { counts[o.status] = (counts[o.status] || 0) + 1 })
  const data = Object.entries(counts).map(([key, value]) => ({
    name: STATUS_LABELS[key] || key,
    value,
    fill: STATUS_COLORS[key] || C.sunken,
  }))
  if (data.length === 0) return null
  return (
    <ChartCard title="طلبات المقاول حسب الحالة">
      <PieChart>
        <Pie data={data} dataKey="value" nameKey="name" innerRadius={55} outerRadius={90} paddingAngle={2}>
          {data.map((d, i) => <Cell key={i} fill={d.fill} />)}
        </Pie>
        <Tooltip formatter={v => [v + ' طلب']} contentStyle={tooltipStyle} />
        <Legend formatter={value => <span style={{ color: 'var(--ink)', fontSize: 13 }}>{value}</span>} />
      </PieChart>
    </ChartCard>
  )
}