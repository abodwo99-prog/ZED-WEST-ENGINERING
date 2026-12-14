import React from 'react'
import { STAGE_LABELS } from '../lib/roles'

export const STATUS_LABELS = {
  new: 'جديد',
  assigned: 'مسند',
  scheduled: 'مجدول',
  awaiting_workers: 'في انتظار العمال',
  in_progress: 'قيد التنفيذ',
  stopped: 'متوقف',
  completed: 'منتهي',
  overdue: 'متأخر',
  cancelled: 'ملغي',
}

export function StatusBadge({ status }) {
  return <span className={`badge badge-${status}`}>{STATUS_LABELS[status] || status}</span>
}

const STAGE_TONE = { closed: 'completed', cancelled: 'overdue', new: 'new', execution: 'in_progress', ready: 'scheduled' }

// متأخر بيظهر جنب المرحلة
export function StageBadge({ stage, status }) {
  return (
    <>
      <span className={`badge badge-${STAGE_TONE[stage] || 'assigned'}`}>{STAGE_LABELS[stage] || stage}</span>
      {status === 'overdue' && <> <span className="badge badge-overdue">متأخر</span></>}
    </>
  )
}

// الأولويات: 1 = 24 ساعة (يوم عمل) ، 2 = 72 ساعة (3 أيام عمل) ، 3 = 120 ساعة (5 أيام عمل)
// يوم العمل = شيفت من 9 ص لـ 5 م، والإجازات الرسمية مابتتحسبش
export const PRIORITY_DAYS = { 1: 1, 2: 3, 3: 5 }
export const PRIORITY_LABELS = { 1: 'أولوية 1', 2: 'أولوية 2', 3: 'أولوية 3' }
export const PRIORITY_OPTIONS = [
  { value: '1', label: 'أولوية 1 — 24 ساعة (يوم عمل واحد)' },
  { value: '2', label: 'أولوية 2 — 72 ساعة (3 أيام عمل)' },
  { value: '3', label: 'أولوية 3 — 120 ساعة (5 أيام عمل)' },
]

export function PriorityBadge({ priority }) {
  return (
    <span className={`badge badge-priority-${priority}`}>
      {PRIORITY_LABELS[priority] || priority}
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
