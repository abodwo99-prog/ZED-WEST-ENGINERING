import React from 'react'

export const STATUS_LABELS = {
  new: 'جديد',
  assigned: 'مسند',
  scheduled: 'مجدول',
  awaiting_workers: 'في انتظار العمال',
  in_progress: 'قيد التنفيذ',
  stopped: 'متوقف',
  completed: 'منتهي',
  overdue: 'متأخر',
}

export function StatusBadge({ status }) {
  return <span className={`badge badge-${status}`}>{STATUS_LABELS[status] || status}</span>
}

export function PriorityBadge({ priority }) {
  return (
    <span className={`badge badge-priority-${priority}`}>
      {priority === 'urgent' ? 'عاجل' : 'عادي'}
    </span>
  )
}

export function capacityColor(available, threshold = 1) {
  if (available <= 0) return 'red'
  if (available <= threshold) return 'amber'
  return 'green'
}

export function CapacityBadge({ available, threshold = 1 }) {
  const c = capacityColor(available, threshold)
  const label = c === 'red' ? 'لا يوجد متاح' : c === 'amber' ? 'طاقة منخفضة' : 'متاح'
  return (
    <span className={`badge badge-capacity-${c}`}>
      <span className="dot" style={{ background: 'currentColor' }} />
      {label}
    </span>
  )
}

export function CapacityGauge({ total, available }) {
  const pct = total > 0 ? Math.round((available / total) * 100) : 0
  const c = capacityColor(available)
  const color = c === 'red' ? 'var(--bad)' : c === 'amber' ? 'var(--amber)' : 'var(--good)'
  return (
    <div className="gauge">
      <span style={{ width: `${pct}%`, background: color }} />
    </div>
  )
}
