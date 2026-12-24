import React, { useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import { PRIORITY_OPTIONS } from './Badges'
import { STAGE_LABELS, ROLE_LABEL, STAGE_OWNER, isProviderRole, rolesOf } from '../lib/roles'
import { uploadOrderFile } from '../lib/upload'
import QuotationModal from './QuotationModal'
import { refOf } from '../lib/orderRef'

const toIso = v => (v ? new Date(v).toISOString() : '')

// إجراءات المرحلة الحالية — بتظهر لصاحب المرحلة (أو المدير) بس
export default function WorkflowPanel({ order, specialties, images, onDone }) {
  const { profile } = useAuth()
  const role = profile?.role
  const isAdmin = role === 'admin'
  const mine = !isProviderRole(role) || profile.contractor_id === order.contractor_id
  const stage = order.stage
  const [f, setF] = useState({})
  const [contractors, setContractors] = useState([])
  const [workers, setWorkers] = useState([])
  const [free, setFree] = useState(null)
  const [busy, setBusy] = useState(false)
  const [canApprove, setCanApprove] = useState(null)
  const [showQuote, setShowQuote] = useState(false)
  const [booked, setBooked] = useState({})    // عمال محجوزين في اليوم المختار لطلبات تانية
  const [team, setTeam] = useState(null)       // العمال المختارين للمعاينة
  const [link, setLink] = useState('')

  const set = (k, v) => setF(prev => ({ ...prev, [k]: v }))
  const is = (...roles) => isAdmin || (roles.some(x => rolesOf(role).includes(x)) && mine)
  const specialtyId = f.specialty_id ?? order.specialty_id ?? ''

  useEffect(() => { setF({}) }, [stage, order.id])

  useEffect(() => {
    if (stage === 'new') supabase.from('contractors').select('id, name').order('name').then(({ data }) => setContractors(data || []))
    if (stage === 'working_diagnosis' && order.contractor_id) {
      supabase.from('workers').select('id, name, specialties(name)').eq('contractor_id', order.contractor_id).eq('active', true).order('name')
        .then(({ data }) => setWorkers(data || []))
    }
  }, [stage, order.contractor_id])

  // هل فيه فني متاح للتخصص؟
  useEffect(() => {
    setFree(null)
    if (!['assigned', 'working_client'].includes(stage) || !specialtyId || !order.contractor_id) return
    supabase.rpc('has_free_worker', { p_contractor: order.contractor_id, p_specialty: specialtyId })
      .then(({ data, error }) => { if (!error) setFree(!!data) })
  }, [stage, specialtyId, order.contractor_id])

  useEffect(() => {
    if (stage !== 'compensation_approval') return
    setCanApprove(null)
    supabase.rpc('can_approve').then(({ data, error }) => setCanApprove(error ? false : !!data))
  }, [stage])

  async function run(action, data = {}) {
    setBusy(true)
    const { error } = await supabase.rpc('order_action', { p_order_id: order.id, p_action: action, p_data: data })
    setBusy(false)
    if (error) return alert('خطأ: ' + error.message)
    setF({})
    onDone()
  }

  async function rpcRun(fn, args) {
    setBusy(true)
    const { error } = await supabase.rpc(fn, args)
    setBusy(false)
    if (error) return alert('خطأ: ' + error.message)
    setF({})
    onDone()
  }

  async function upload(e, opts) {
    const file = e.target.files[0]
    if (!file) return
    setBusy(true)
    const kind = opts.kind === 'auto' ? (file.type.startsWith('video/') ? 'video' : null) : opts.kind
    const err = await uploadOrderFile(order.id, file, { ...opts, kind, actorId: profile.id })
    setBusy(false)
    if (err) return alert('فشل رفع الملف: ' + err)
    onDone()
  }

  async function makeLink() {
    setBusy(true)
    const { data, error } = await supabase.rpc('create_upload_link', { p_order_id: order.id })
    setBusy(false)
    if (error) return alert('خطأ: ' + error.message)
    setLink(`${window.location.origin}${window.location.pathname}#/upload/${data}`)
  }

  const toLocalInput = d => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16) }
  const inspSlot = f.insp_slot ?? (order.inspection_at ? toLocalInput(order.inspection_at) : '')
  const fmtT = d => new Date(d).toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' })
  useEffect(() => {
    if (stage !== 'working_diagnosis') return
    if (!inspSlot) { setBooked({}); return }
    const from = new Date(inspSlot)
    supabase.rpc('workers_booked_between', { p_from: from.toISOString(), p_to: new Date(from.getTime() + 3600 * 1000).toISOString() }).then(({ data }) => {
      const m = {}
      ;(Array.isArray(data) ? data : []).filter(b => b.order_id !== order.id).forEach(b => { m[b.worker_id] = b.order_ref })
      setBooked(m)
    })
  }, [stage, inspSlot, order.id])

  async function releaseTeam() {
    setBusy(true)
    const { error } = await supabase.rpc('release_inspection_workers', { p_order: order.id })
    setBusy(false)
    if (error) return alert('خطأ: ' + error.message)
    onDone()
  }

  async function reserveTeam() {
    if (!inspSlot) return alert('حدد ميعاد المعاينة الأول')
    setBusy(true)
    const { error } = await supabase.rpc('reserve_workers', { p_order: order.id, p_workers: team ?? order.inspection_team ?? [], p_slot: new Date(inspSlot).toISOString() })
    setBusy(false)
    if (error) return alert('خطأ: ' + error.message)
    onDone()
  }

  async function dispatchTeam() {
    setBusy(true)
    const { error } = await supabase.rpc('dispatch_inspection', { p_order_id: order.id, p_workers: team ?? order.inspection_team ?? [] })
    setBusy(false)
    if (error) return alert('خطأ: ' + error.message)
    onDone()
  }

  const btn = (label, onClick, cls = 'btn-primary', disabled = false) => (
    <button type="button" className={`btn ${cls}`} disabled={busy || disabled} onClick={onClick}>{label}</button>
  )
  const input = (k, label, type = 'text', def = '') => (
    <div className="field">
      <label>{label}</label>
      <input type={type} value={f[k] ?? def} onChange={e => set(k, e.target.value)} />
    </div>
  )
  const note = (label) => (
    <div className="field"><label>{label}</label><textarea rows={2} value={f.note ?? ''} onChange={e => set('note', e.target.value)} /></div>
  )
  const row = children => <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>{children}</div>
  const noTech = free === false && <div className="alert alert-bad">مفيش فني متاح للتخصص ده دلوقتي — ماينفعش تحدد ميعاد.</div>
  const hasPop = images.some(i => i.kind === 'pop')
  const hasAfter = images.some(i => i.stage === 'after')

  let body = null

  if (stage === 'new' && is('fm_dispatcher')) body = <>
    <div className="form-grid">
      <div className="field">
        <label>المقاول</label>
        <select value={f.contractor_id ?? order.contractor_id ?? ''} onChange={e => set('contractor_id', e.target.value)}>
          <option value="">اختر مقاولاً...</option>
          {contractors.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>
      <div className="field">
        <label>الأولوية</label>
        <select value={f.priority ?? order.priority} onChange={e => set('priority', e.target.value)}>
          {PRIORITY_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </div>
    </div>
    {btn('إرسال لـ Provider Dispatcher', () => run('send_to_provider', { contractor_id: f.contractor_id ?? order.contractor_id ?? '', priority: f.priority ?? order.priority }))}
  </>

  if (stage === 'assigned' && is('provider_dispatcher')) body = <>
    <div className="form-grid">
      <div className="field">
        <label>التخصص (بعد التأكيد مع العميل)</label>
        <select value={specialtyId} onChange={e => set('specialty_id', e.target.value)}>
          <option value="">اختر التخصص...</option>
          {specialties.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </div>
      {input('inspection_at', 'ميعاد المعاينة', 'datetime-local')}
    </div>
    <div className="field"><label>وصف المطلوب</label><textarea rows={2} value={f.problem_description ?? order.problem_description} onChange={e => set('problem_description', e.target.value)} /></div>
    {noTech}
    <div style={{ borderTop: '1px dashed var(--line)', margin: '14px 0', paddingTop: 10 }}>
      <div className="muted" style={{ fontSize: 13, marginBottom: 6 }}>لو الطلب مش هيتنفذ (العميل رفض أو مش متاح…) اطلب إلغاءه — FM Dispatcher بيوافق ويقفله.</div>
      <div className="field"><label>شرح سبب الإلغاء (مطلوب)</label>
        <textarea rows={2} value={f.cancel_reason ?? ''} onChange={e => set('cancel_reason', e.target.value)} /></div>
      {btn('🚫 طلب إلغاء — موافقة FM Dispatcher', () => rpcRun('cancel_request', { p_order_id: order.id, p_reason: f.cancel_reason ?? '' }), 'btn-danger')}
    </div>
    {btn('تأكيد وإرسال لـ Provider Admin', () => run('confirm_inspection', { specialty_id: specialtyId, inspection_at: toIso(f.inspection_at), problem_description: f.problem_description ?? order.problem_description }), 'btn-primary', free === false)}
  </>

  if (stage === 'working_diagnosis' && is('provider_admin')) body = <>
    {order.client_note && <div className="alert alert-amber">مطلوب من Dispatcher: {order.client_note}</div>}
    <div className="field">
      <label>العمال اللي هيطلعوا المعاينة</label>
      <div className="field" style={{ maxWidth: 260 }}>
        <label style={{ fontSize: 12 }}>ميعاد المعاينة (العمال بيتحجزوا ساعة من الميعاد)</label>
        <input type="datetime-local" value={inspSlot} onChange={e => { set('insp_slot', e.target.value); setTeam(null) }} />
      </div>
      <div className="worker-pick">
        {workers.map(w => {
          const cur = team ?? order.inspection_team ?? []
          const sel = cur.includes(w.id)
          const bk = booked[w.id]
          return <label key={w.id} className={'worker-chip' + (sel ? ' on' : '') + (bk ? ' booked' : '')} title={bk ? 'محجوز في الميعاد ده على طلب ' + bk : ''} style={bk ? { opacity: 0.5 } : undefined}>
            <input type="checkbox" checked={sel} disabled={!!bk} onChange={() => setTeam(sel ? cur.filter(x => x !== w.id) : [...cur, w.id])} />
            <span className="wc-name">{w.name}</span>
            <span className="wc-spec">{bk ? 'محجوز — طلب ' + bk : w.specialties?.name}</span>
          </label>
        })}
      </div>
      <div className="muted" style={{ fontSize: 12, margin: '6px 0' }}>المحدّدين: {(team ?? order.inspection_team ?? []).length}</div>
      {btn('🔒 حجز العمالة للميعاد (من غير إشعار)', reserveTeam, 'btn-ghost', !(team ?? order.inspection_team ?? []).length || !inspSlot)}
      {order.inspection_team?.length > 0 && order.inspection_at && <div className="muted" style={{ fontSize: 12, margin: '4px 0' }}>العمال محجوزين لميعاد {fmtT(order.inspection_at)} — بيتفكوا بعد ساعة، أو دوس "فك الحجز" لما المعاينة تخلص.</div>}
      {order.inspection_team?.length > 0 && btn('🔓 خلصت المعاينة — فك حجز العمالة', releaseTeam, 'btn-ghost', false)}
      {btn('🚗 العمالة في الطريق للمعاينة — إشعار للكل', dispatchTeam, 'btn-ghost', !(team ?? order.inspection_team ?? []).length)}
      {order.inspection_dispatched_at && <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>اتبعت إشعار الخروج {new Date(order.inspection_dispatched_at).toLocaleString('ar-EG')}</div>}
    </div>
    <div className="form-grid">
      {input('estimated_cost', 'التكلفة (ج.م)', 'number', order.estimated_cost ?? '')}
    </div>
    <div className="field"><label>التشخيص الحقيقي</label><textarea rows={2} value={f.diagnosis ?? order.diagnosis ?? ''} onChange={e => set('diagnosis', e.target.value)} /></div>
    <div className="form-grid">
      {input('parts_needed', 'القطع / الأشياء المطلوبة', 'text', order.parts_needed ?? '')}
      <div className="field">
        <label>التوفر</label>
        <select value={f.parts_available ?? String(order.parts_available ?? true)} onChange={e => set('parts_available', e.target.value)}>
          <option value="true">متوفرة</option>
          <option value="false">لسه هتتوفر</option>
        </select>
      </div>
    </div>
    <div className="form-grid">
      {input('earliest_start', 'أقرب ميعاد تقدر تطلع فيه', 'datetime-local')}
      {input('workers_required', 'عدد العمال المطلوب', 'number', order.workers_required)}
    </div>
    <div className="field"><label>صورة أو فيديو (اختياري — أقصى 50 ميجا)</label><input type="file" accept="image/*,video/*" disabled={busy} onChange={e => upload(e, { stage: 'before', kind: 'auto' })} /></div>
    <div className="field">
      <button type="button" className="btn btn-ghost" disabled={busy} onClick={makeLink}>🔗 لينك رفع للفني (من غير تسجيل دخول)</button>
      {link && <div className="alert alert-info" style={{ marginTop: 8, wordBreak: 'break-all' }}>
        {link}
        <div style={{ marginTop: 6, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigator.clipboard?.writeText(link)}>نسخ</button>
          <a className="btn btn-ghost btn-sm" target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent('ارفع صور/فيديو المعاينة لطلب ' + refOf(order) + ' من هنا:\n' + link)}`}>إرسال واتساب</a>
        </div>
        <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>اللينك صالح 48 ساعة، والملفات بتظهر لك للموافقة الأول.</div>
      </div>}
    </div>
    {btn('تم التحديد — رجوع لـ Provider Dispatcher', () => run('submit_diagnosis', {
      inspector_worker_id: (team ?? order.inspection_team ?? [])[0] ?? order.inspector_worker_id ?? '',
      diagnosis: f.diagnosis ?? order.diagnosis ?? '',
      estimated_cost: String(f.estimated_cost ?? order.estimated_cost ?? ''),
      parts_needed: f.parts_needed ?? order.parts_needed ?? '',
      parts_available: f.parts_available ?? String(order.parts_available ?? true),
      earliest_start: toIso(f.earliest_start) || order.earliest_start || '',
      workers_required: String(f.workers_required ?? order.workers_required),
    }))}
    <hr style={{ margin: '14px 0', border: 0, borderTop: '1px solid var(--line)' }} />
    <div className="field"><label>الشغل اتعمل أثناء المعاينة؟ اكتب الشغل اللي اتعمل (بعد تعبئة الفني والتشخيص والتكلفة فوق)</label>
      <textarea rows={2} value={f.done_note ?? ''} onChange={e => set('done_note', e.target.value)} /></div>
    {btn('الشغل اتعمل أثناء المعاينة — روح لـ Collecting Cost', () => run('work_done_in_inspection', {
      inspector_worker_id: (team ?? order.inspection_team ?? [])[0] ?? order.inspector_worker_id ?? '',
      diagnosis: f.diagnosis ?? order.diagnosis ?? '',
      estimated_cost: String(f.estimated_cost ?? order.estimated_cost ?? ''),
      note: f.done_note,
    }), 'btn-ghost')}
    <hr style={{ margin: '14px 0', border: 0, borderTop: '1px solid var(--line)' }} />
    {note('فيه تأخير؟ اكتب السبب بالتفصيل')}
    {btn('إرسال التأخير لـ Provider Dispatcher', () => run('report_delay', { note: f.note }), 'btn-ghost')}
  </>

  if (stage === 'working_client' && is('provider_dispatcher')) {
    const delayed = !!order.delay_reason || !order.diagnosis
    body = <>
      {!delayed && <>
        {input('scheduled_at', 'ميعاد بدء الأعمال', 'datetime-local')}
        {noTech}
      </>}
      {note('ملاحظة (مطلوبة للتأجيل أو الرجوع أو الإلغاء)')}
      {row(<>
        {!delayed && btn('العميل وافق — Collecting Cost', () => run('client_approved', { scheduled_at: toIso(f.scheduled_at), note: f.note }), 'btn-primary', free === false)}
        {btn('تأجيل', () => run('postpone', { note: f.note }), 'btn-ghost')}
        {btn('رجوع لـ Provider Admin', () => run('return_to_admin', { note: f.note }), 'btn-ghost')}
        {btn('العميل رفض — إلغاء', () => run('cancel', { note: f.note }), 'btn-danger')}
      </>)}
      <div style={{ borderTop: '1px dashed var(--line)', margin: '14px 0', paddingTop: 10 }}>
        <div className="muted" style={{ fontSize: 13, marginBottom: 6 }}>لو الحالة تسريب (Leakage) بتتحول لمسار Leakage Compensations — بتحتاج موافقة FM Dispatcher وبعدها Zone Owners بيتابعوها.</div>
        <div className="field"><label>سبب التحويل لـ Leakage Compensations (مطلوب)</label>
          <textarea rows={2} value={f.leak_reason ?? ''} onChange={e => set('leak_reason', e.target.value)} /></div>
        {btn('💧 تحويل لـ Leakage Compensations', () => rpcRun('leakage_request', { p_order_id: order.id, p_reason: f.leak_reason ?? '' }), 'btn-ghost')}
      </div>
    </>
  }

  if (stage === 'collecting_cost' && is('fm_admin')) body = <>
    {order.done_in_inspection && <div className="alert alert-info">الشغل اتعمل أثناء المعاينة: {order.execution_notes} — بعد الدفع (أو الموافقة) الطلب هيروح للمراجعة على طول.</div>}
    {order.review_note && <div className="alert alert-amber">{order.review_note}</div>}
    <div className="form-grid">
      {input('customer_name', 'اسم العميل', 'text', order.customer_name)}
      {input('customer_phone', 'هاتف العميل', 'text', order.customer_phone || '')}
    </div>
    <div className="form-grid">
      {input('unit_number', 'رقم الوحدة', 'text', order.unit_number)}
      {input('estimated_cost', 'التكلفة (ج.م)', 'number', order.estimated_cost ?? '')}
    </div>
    {btn('💾 حفظ التعديلات', () => run('fm_edit', { customer_name: f.customer_name, customer_phone: f.customer_phone, unit_number: f.unit_number, estimated_cost: String(f.estimated_cost ?? '') }), 'btn-ghost')}
    <button type="button" className="btn btn-ghost" style={{ marginInlineStart: 8 }} onClick={() => setShowQuote(true)}>📄 عرض سعر للعميل</button>
    {showQuote && <QuotationModal order={order} specialtyName={specialties?.find(x => x.id === specialtyId)?.name} actorId={profile.id} estimatedCost={f.estimated_cost ?? order.estimated_cost} customerPhone={f.customer_phone ?? order.customer_phone} unitNumber={f.unit_number ?? order.unit_number} customerName={f.customer_name ?? order.customer_name} onClose={() => setShowQuote(false)} />}
    <div className="field" style={{ marginTop: 14 }}><label>إثبات الدفع POP {hasPop && '✅ مرفوع'}</label><input type="file" accept="image/*,application/pdf" disabled={busy} onChange={e => upload(e, { stage: 'before', kind: 'pop' })} /></div>
    {note('ملاحظة (مطلوبة للـ Compensation أو المتابعة بدون دفع أو الإلغاء)')}
    {row(<>
      {btn('تم الدفع', () => run('mark_paid'), 'btn-primary', !hasPop)}
      {btn('تم إبلاغ العميل ولم يدفع — طلب موافقة المدير للمتابعة', () => run('mark_unpaid', { note: f.note }), 'btn-ghost')}
      {btn('Compensation (محتاج موافقة المدير)', () => run('request_compensation', { note: f.note }), 'btn-ghost')}
      {btn('إلغاء الطلب', () => run('cancel', { note: f.note }), 'btn-danger')}
    </>)}
  </>

  if (stage === 'compensation_approval' && isAdmin) {
    const unpaid = order.payment_status === 'unpaid_pending'
    body = <>
      <div className="alert alert-amber">{unpaid ? 'طلب المتابعة بدون دفع' : 'طلب Compensation'}{order.review_note ? ` — ${order.review_note}` : ''}</div>
      {canApprove === false ? <div className="alert alert-info">الموافقة دي من حساب المدير المسؤول عن الموافقات بس.</div> : <>
        {note('ملاحظة (مطلوبة للرفض)')}
        {row(<>
          {btn(unpaid ? 'موافقة — كمّل الطلب بدون دفع' : 'موافقة على Compensation', () => run('approve_compensation'), 'btn-primary', canApprove === null)}
          {btn('رفض', () => run('reject_compensation', { note: f.note }), 'btn-danger', canApprove === null)}
        </>)}
      </>}
    </>
  }

  if (stage === 'ready' && is('provider_admin')) body = <>
    <div className="alert alert-info">{order.payment_status === 'paid' ? 'مدفوع وجاهز للتشغيل.' : 'جاهز للتشغيل — لم يتم الدفع (العميل اتبلغ).'} خصص الفنيين والعمال من «تخصيص العمال» وبعدين ابدأ التنفيذ.</div>
    {btn('بدء التنفيذ', () => run('send_to_site'))}
  </>

  if (stage === 'execution' && is('provider_admin')) {
    const canFinish = is('provider_admin')
    body = <>
      {order.review_note && <div className="alert alert-amber">ملاحظات المراجعة: {order.review_note}</div>}
      {note('بتعملوا إيه النهارده؟')}
      {canFinish && !hasAfter && <div className="muted" style={{ fontSize: 13 }}>ارفع صورة «بعد انتهاء العمل» من قسم رفع الصور علشان تقدر تنهي.</div>}
      {row(<>
        {btn('إضافة تحديث يومي', () => run('daily_update', { note: f.note }), 'btn-ghost')}
        {canFinish && btn('خلص الشغل — Works Verifying', () => run('finish_work', { note: f.note }), 'btn-primary', !hasAfter)}
      </>)}
    </>
  }

  if (stage === 'debt_collection' && (is('fm_admin') || is('admin'))) body = <>
    <div className="alert alert-amber">الوحدة عليها مديونية {Number(order.debt_total || 0).toLocaleString('en-US')} ج — حصّلها من العميل الأول. لو مدفعش اكتب شرح وابعت للمدير.</div>
    {row(btn('✔ العميل دفع المديونية — كمّل الطلب', () => rpcRun('debt_collected', { p_order: order.id }), 'btn-primary'))}
    {note('شرح الطلب للمدير (لو العميل مدفعش)')}
    {row(btn('📨 العميل مدفعش — اطلب موافقة المدير', () => { if (!(f.note || '').trim()) return alert('اكتب شرح الطلب للمدير الأول'); return rpcRun('debt_request_approval', { p_order: order.id, p_note: f.note }) }))}
  </>

  if (stage === 'debt_approval' && is('admin')) body = <>
    <div className="alert alert-amber">الوحدة عليها مديونية {Number(order.debt_total || 0).toLocaleString('en-US')} ج — شرح الموظف: {order.debt_note}</div>
    {note('ملاحظة (مطلوبة للرفض)')}
    {row(<>
      {btn('موافقة — كمّل الطلب', () => rpcRun('debt_decide', { p_order: order.id, p_approve: true, p_note: f.note ?? null }))}
      {btn('رفض — اقفل الطلب', () => rpcRun('debt_decide', { p_order: order.id, p_approve: false, p_note: f.note ?? null }), 'btn-danger')}
    </>)}
  </>

  if (stage === 'cancel_approval' && is('fm_dispatcher')) body = <>
    <div className="alert alert-amber">Provider Dispatcher طلب إلغاء الطلب — {order.cancel_request_reason}</div>
    {note('ملاحظة (مطلوبة للرفض)')}
    {row(<>
      {btn('موافقة — إلغاء وإقفال الطلب', () => rpcRun('cancel_decide', { p_order_id: order.id, p_approve: true, p_note: f.note ?? null }), 'btn-danger')}
      {btn('رفض — رجوع لإسناد للمقاول', () => rpcRun('cancel_decide', { p_order_id: order.id, p_approve: false, p_note: f.note ?? null }))}
    </>)}
  </>

  if (stage === 'leakage_approval' && is('fm_dispatcher')) body = <>
    <div className="alert alert-amber">Provider Admin طلب تحويل الطلب لـ Leakage Compensations — {order.leakage_reason}</div>
    {input('leakage_zone', 'Zone (اختياري)', 'text', '')}
    {note('ملاحظة (مطلوبة للرفض)')}
    {row(<>
      {btn('موافقة — حوّل لـ Zone Owners', () => rpcRun('leakage_decide', { p_order_id: order.id, p_approve: true, p_note: f.note ?? null, p_zone: f.leakage_zone ?? null }))}
      {btn('رفض — رجوع للمعاينة', () => rpcRun('leakage_decide', { p_order_id: order.id, p_approve: false, p_note: f.note ?? null, p_zone: null }), 'btn-danger')}
    </>)}
  </>

  if (stage === 'leakage' && (is('zone_owner') || profile?.zone_access)) body = <>
    <div className="alert alert-info">سبب التحويل: {order.leakage_reason}{order.leakage_zone ? ` — Zone: ${order.leakage_zone}` : ''}</div>
    {note('تحديث الشغل (مطلوب)')}
    {row(<>
      {btn('إضافة تحديث — جاري', () => rpcRun('leakage_update', { p_order_id: order.id, p_status: 'in_progress', p_note: f.note ?? null }), 'btn-ghost')}
      {btn('تم — إقفال الطلب', () => rpcRun('leakage_update', { p_order_id: order.id, p_status: 'completed', p_note: f.note ?? null }))}
    </>)}
  </>

  if (stage === 'verifying' && is('opm_site_eng')) body = <>
    {note('ملاحظات (مطلوبة لو الشغل محتاج تعديل)')}
    {row(<>
      {btn('أؤكد إن الأعمال تمت ومطابقة — إغلاق', () => run('verify_ok', { note: f.note }))}
      {btn('رجوع للتنفيذ', () => run('verify_reject', { note: f.note }), 'btn-danger')}
    </>)}
  </>

  if (stage === 'closed' || stage === 'cancelled') return null

  return (
    <div className="card card-pad" style={{ marginTop: 16, border: body ? '2px solid var(--brand)' : undefined }}>
      <div className="section-title" style={{ marginTop: 0 }}>{STAGE_LABELS[stage]}</div>
      {body || <div className="muted" style={{ fontSize: 13 }}>الطلب دلوقتي عند: <b>{ROLE_LABEL[STAGE_OWNER[stage]]}</b></div>}
    </div>
  )
}
