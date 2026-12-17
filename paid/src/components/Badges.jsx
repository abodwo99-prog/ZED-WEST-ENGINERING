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

const PAY_BADGE = {
  paid: ['💳', 'مدفوع', 'var(--good)', 'var(--good-soft)'],
  unpaid: ['⏳', 'غير مدفوع', 'var(--bad)', 'var(--bad-soft)'],
  unpaid_pending: ['🕓', 'غير مدفوع — مستني موافقة المدير', 'var(--amber)', 'var(--orange-tint)'],
  compensation_pending: ['🕓', 'Compensation — مستني الموافقة', 'var(--amber)', 'var(--orange-tint)'],
  compensation_approved: ['🎁', 'Compensation — معتمد', 'var(--accent)', 'var(--orange-tint)'],
}
const BEFORE_COST = ['new', 'assigned', 'working_diagnosis', 'working_client', 'cancelled']

// أيقونة حالة الدفع — بتظهر من مرحلة تحصيل التكلفة وما بعدها. compact = أيقونة بس (للجداول)
export function PaymentBadge({ order, compact }) {
  if (!order || BEFORE_COST.includes(order.stage) || order.payment_status === 'not_required') return null
  const [icon, label, color, bg] = PAY_BADGE[order.payment_status] || PAY_BADGE.unpaid
  if (compact) return <span title={label} aria-label={label} style={{ marginInlineStart: 6, fontSize: 15, cursor: 'help' }}>{icon}</span>
  return <span className="badge" title={label} style={{ color, background: bg, border: '1px solid ' + color, fontWeight: 700 }}>{icon} {label}</span>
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
