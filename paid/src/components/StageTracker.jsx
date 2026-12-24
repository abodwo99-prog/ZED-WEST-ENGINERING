import React from 'react'
import { STAGE_LABELS, ROLE_LABEL, STAGE_OWNER } from '../lib/roles'
import { useAuth } from '../context/AuthContext'

export const TRACKER_LABELS = {
  new: 'طلب جديد', assigned: 'إسناد للمقاول', working_diagnosis: 'المعاينة والتشخيص', working_client: 'رد العميل',
  collecting_cost: 'تحصيل التكلفة', compensation_approval: 'موافقة المدير', ready: 'جاهز للتشغيل',
  execution: 'التنفيذ', verifying: 'مراجعة الأعمال', closed: 'مقفول',
  cancel_approval: 'موافقة إلغاء', debt_approval: 'موقوف — مديونية', debt_collection: 'تحصيل مديونية', leakage_approval: 'موافقة التحويل', leakage: 'Leakage Compensations',
}
const MAIN = ['new', 'assigned', 'working_diagnosis', 'working_client', 'collecting_cost', 'ready', 'execution', 'verifying', 'closed']

// شريط المراحل فوق الطلب: المرحلة الحالية منوّرة، اللي فاتت متعلّم عليها، اللي جاية باهتة
export default function StageTracker({ order, logs }) {
  const { profile } = useAuth()
  const stage = order.stage
  const cancelled = stage === 'cancelled'
  const hadApproval = stage === 'compensation_approval'
    || logs.some(l => l.action === 'stage_action' && ['mark_unpaid', 'request_compensation'].includes(l.details?.action))
  const leakageBranch = ['leakage_approval', 'leakage'].includes(stage) || !!order.leakage_status
  const steps = leakageBranch ? ['new', 'assigned', 'working_diagnosis', 'working_client', 'leakage_approval', 'leakage', 'closed']
    : hadApproval ? [...MAIN.slice(0, 5), 'compensation_approval', ...MAIN.slice(5)] : MAIN
  // اتخلص في المعاينة: اللي فاضل بس التحصيل (FM Admin) والمراجعة والقفل
  const doneInInspection = !!order.done_in_inspection && !leakageBranch
  const shownSteps = doneInInspection ? steps.filter(s => ['collecting_cost', 'compensation_approval', 'verifying', 'closed'].includes(s)) : steps

  // لو الطلب اتلغى، آخر مرحلة وصلها
  const cancelFrom = [...logs].reverse().find(l => l.action === 'stage_action' && ['cancel', 'cancel_approved'].includes(l.details?.action))?.details?.from
  const at = (cancelled ? cancelFrom : stage) === 'cancel_approval' ? 'assigned' : ['debt_approval', 'debt_collection'].includes(cancelled ? cancelFrom : stage) ? 'new' : (cancelled ? cancelFrom : stage)
  const cur = shownSteps.indexOf(at)
  const viaInspection = !!order.done_in_inspection

  const owner = STAGE_OWNER[stage]
  const ownerLabel = ROLE_LABEL[owner] || ''
  const myTurn = !cancelled && stage !== 'closed' && profile?.role === owner
    && (stage !== 'compensation_approval' || profile?.is_approver !== false)

  return (
    <div className="card card-pad stg-wrap">
      <div className="stg-banner">
        {cancelled ? <span className="stg-pill bad">الطلب ملغي</span>
          : stage === 'closed' ? <span className="stg-pill good">الطلب اتقفل</span>
          : <>
              <span className="stg-now">المرحلة الحالية: <b>{STAGE_LABELS[stage]}</b></span>
              <span className="stg-owner">عند: <b>{ownerLabel}</b></span>
              {myTurn ? <span className="stg-pill turn">دورك دلوقتي</span> : <span className="stg-pill wait">في انتظار {ownerLabel}</span>}
            </>}
      </div>

      <ol className="stg-track" aria-label="مراحل الطلب">
        {shownSteps.map((st, i) => {
          const skipped = viaInspection && ['ready', 'execution'].includes(st) && (cur > i || stage === 'verifying' || stage === 'closed')
          const state = cur < 0 ? 'todo' : skipped ? 'skip' : i < cur ? 'done' : i === cur ? (cancelled ? 'stopped' : stage === 'closed' ? 'done' : 'current') : 'todo'
          return (
            <li key={st} className={`stg-step ${state}`} aria-current={state === 'current' ? 'step' : undefined}>
              <span className="stg-dot">{state === 'done' ? '✓' : state === 'stopped' ? '✕' : state === 'skip' ? '↷' : i + 1}</span>
              <span className="stg-name">{TRACKER_LABELS[st]}</span>
              <span className="stg-who">{state === 'skip' ? 'اتخطّى' : ROLE_LABEL[STAGE_OWNER[st]] || ''}</span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
