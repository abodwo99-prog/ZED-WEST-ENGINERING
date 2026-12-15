import React from 'react'
import { STAGE_LABELS, ROLE_LABEL, STAGE_OWNER, PAYMENT_LABELS, CUSTOMER_TYPES } from '../lib/roles'
import { describeEvent } from '../lib/orderEvents'

const fmt = d => new Date(d).toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' })

// بيانات اتسجلت في كل مرحلة (من الطلب نفسه) — بتظهر في كارت المرحلة
function stageFacts(stage, o, workers) {
  const money = v => (v != null ? `${Number(v).toLocaleString('ar-EG')} ج.م` : null)
  const rows = {
    new: [['العميل', o.customer_name && `${o.customer_name}${o.customer_type ? ' — ' + CUSTOMER_TYPES[o.customer_type] : ''}`], ['الهاتف', o.customer_phone], ['الوحدة', o.unit_number], ['المشكلة', o.problem_description]],
    assigned: [['المقاول', o.contractors?.name], ['ميعاد المعاينة', o.inspection_at && fmt(o.inspection_at)]],
    working_diagnosis: [['الفني اللي عاين', o.inspector?.name], ['التشخيص', o.diagnosis], ['قطع الغيار', o.parts_needed && `${o.parts_needed}${o.parts_available ? ' (متوفرة)' : ' (غير متوفرة)'}`], ['أقرب ميعاد للتنفيذ', o.earliest_start && fmt(o.earliest_start)], ['التكلفة المتوقعة', money(o.estimated_cost)], ['سبب التأخير', o.delay_reason], ['الشغل اللي اتعمل أثناء المعاينة', o.done_in_inspection && o.execution_notes]],
    working_client: [['ميعاد بدء الأعمال', o.scheduled_at && fmt(o.scheduled_at)], ['ملاحظة', o.client_note]],
    collecting_cost: [['التكلفة', money(o.estimated_cost)], ['الدفع', PAYMENT_LABELS[o.payment_status]], ['العميل اتبلغ', o.client_informed ? 'أيوه' : null]],
    ready: [['العمال المخصصين', workers.length ? workers.join('، ') : null]],
    execution: [['ملاحظات التنفيذ', !o.done_in_inspection && o.execution_notes]],
    verifying: [['ملاحظات المراجعة', o.review_note]],
  }
  return (rows[stage] || []).filter(([, v]) => v)
}

export default function StageHistory({ order, logs, workerNames }) {
  const asc = [...logs].sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
  // كل حدث بيتنسب للمرحلة اللي حصل فيها: مرحلة أول إجراء نقل بعده (أو المرحلة الحالية)
  let next = order.stage
  const staged = [...asc].reverse().map(l => {
    if (l.action === 'stage_action' && l.details?.from) next = l.details.from
    return { ...l, stage: next }
  }).reverse()

  const groups = []
  for (const l of staged) {
    const g = groups[groups.length - 1]
    if (g && g.stage === l.stage) g.events.push(l)
    else groups.push({ stage: l.stage, events: [l] })
  }
  const finished = ['closed', 'cancelled'].includes(order.stage)
  if (!finished && (!groups.length || groups[groups.length - 1].stage !== order.stage)) groups.push({ stage: order.stage, events: [] })
  const lastOfStage = {}
  groups.forEach((g, i) => { lastOfStage[g.stage] = i })

  return (
    <div className="card card-pad">
      <div className="section-title" style={{ marginTop: 0 }}>سجل العمليات — مرحلة بمرحلة</div>
      {groups.length === 0 && <div className="muted" style={{ fontSize: 13 }}>لا توجد أحداث بعد</div>}
      {groups.map((g, i) => {
        const isCurrent = !finished && g.stage === order.stage && i === groups.length - 1
        const facts = i === lastOfStage[g.stage] ? stageFacts(g.stage, order, workerNames) : []
        const owner = ROLE_LABEL[STAGE_OWNER[g.stage]]
        return (
          <section key={i} className={`stg-card ${isCurrent ? 'current' : 'past'}`}>
            <header className="stg-card-head">
              <span className="stg-card-title">{STAGE_LABELS[g.stage] || g.stage}</span>
              {owner && <span className="stg-card-owner">{owner}</span>}
              <span className={`stg-pill ${isCurrent ? 'turn' : 'good'}`}>{isCurrent ? 'الحالية' : 'خلصت'}</span>
            </header>
            {facts.length > 0 && (
              <dl className="stg-facts">
                {facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
              </dl>
            )}
            {g.events.length === 0 && <div className="muted" style={{ fontSize: 13 }}>لسه ماحصلش حاجة في المرحلة دي — في انتظار {owner}</div>}
            {g.events.map(l => {
              const e = describeEvent(l)
              return (
                <div key={l.id} className="stg-event">
                  <div className="stg-event-meta"><span>{fmt(l.created_at)}</span>{l.actor_label && <b>{l.actor_label}</b>}</div>
                  <div className="stg-event-text">{e.text}</div>
                  {e.note && <blockquote className="stg-note">{e.note}</blockquote>}
                </div>
              )
            })}
          </section>
        )
      })}
    </div>
  )
}
