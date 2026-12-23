import React, { useEffect, useState } from 'react'
import PendingUploads from '../components/PendingUploads'
import { useParams, Link } from 'react-router-dom'
import { supabase, logAction } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import { StageBadge, PaymentBadge, PriorityBadge, PRIORITY_OPTIONS } from '../components/Badges'
import WorkflowPanel from '../components/WorkflowPanel'
import { STAGE_LABELS, ROLE_LABEL, PAYMENT_LABELS, STAGE_OWNER, CUSTOMER_TYPES, hasAnyRole } from '../lib/roles'
import { uploadOrderFile } from '../lib/upload'
import StageTracker from '../components/StageTracker'
import DebtTable from '../components/DebtTable'
import PaymentPanel from '../components/PaymentPanel'
import StageHistory from '../components/StageHistory'
import WhatsAppButton from '../components/WhatsAppButton'
import { prepareFile } from '../lib/media'
import { WHATSAPP_TEMPLATES } from '../lib/whatsapp'
import { refOf, fileRef } from '../lib/orderRef'

// على GitHub Pages الروابط بتمشي بـ # (HashRouter)
const RATING_BASE_URL = window.location.origin + window.location.pathname.replace(/\/$/, '') + '/#'

async function downloadImageFile(url, filename) {
  try {
    const response = await fetch(url)
    const blob = await response.blob()
    const downloadUrl = window.URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = downloadUrl
    a.download = filename || 'image.jpg'
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    window.URL.revokeObjectURL(downloadUrl)
  } catch (err) {
    window.open(url, '_blank')
  }
}

export default function OrderDetail() {
  const { id } = useParams()
  const { profile } = useAuth()
  const isAdmin = profile?.role === 'admin'
  const role = profile?.role
  const [order, setOrder] = useState(null)
  const [availableWorkers, setAvailableWorkers] = useState([])
  const [notPresentWorkers, setNotPresentWorkers] = useState([])
  const [assignedWorkers, setAssignedWorkers] = useState([])
  const [images, setImages] = useState([])
  const [parts, setParts] = useState([])
  const [materials, setMaterials] = useState([])
  const [logs, setLogs] = useState([])
  const [creatorLabel, setCreatorLabel] = useState('')
  const [loading, setLoading] = useState(true)
  const [specialties, setSpecialties] = useState([])
  const [showEditOrder, setShowEditOrder] = useState(false)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const isProviderAdmin = isAdmin || hasAnyRole(role, ['provider_admin'])
  const canAssign = isProviderAdmin && ['ready', 'execution'].includes(order?.stage)
  const canParts = isProviderAdmin && ['working_diagnosis', 'ready', 'execution'].includes(order?.stage)
  // أنواع الصور المسموح برفعها حسب الدور والمرحلة (نفس قاعدة البيانات)
  const s = order?.stage
  const photoStages = isAdmin ? ['before', 'during', 'after']
    : (role === 'fm_dispatcher' && s === 'new') || (role === 'provider_dispatcher' && ['assigned', 'working_client'].includes(s)) ? ['before']
    : hasAnyRole(role, ['provider_admin']) && ['working_diagnosis', 'ready'].includes(s) ? ['before', 'during']
    : hasAnyRole(role, ['provider_admin']) && s === 'execution' ? ['before', 'during', 'after']
    : role === 'opm_site_eng' && s === 'verifying' ? ['during']
    : []

  async function load() {
    setLoading(true)
    const [{ data: o }, { data: sp }] = await Promise.all([
      supabase.from('orders').select('*, specialties(name, low_capacity_threshold), contractors(name), inspector:workers!orders_inspector_worker_id_fkey(name)').eq('id', id).single(),
      supabase.from('specialties').select('id, name, default_duration_normal_minutes, default_duration_urgent_minutes').eq('active', true).order('name'),
    ])
    setOrder(o)
    setSpecialties(sp || [])

    if (o) {
      const [{ data: aw }, { data: img }, { data: sp }, { data: mat }, { data: log }] = await Promise.all([
        supabase.from('order_workers').select('worker_id, workers(name, work_status)').eq('order_id', id).is('released_at', null),
        supabase.from('order_images').select('*').eq('order_id', id).order('uploaded_at'),
        supabase.from('order_spare_parts').select('*').eq('order_id', id),
        supabase.from('order_materials').select('*').eq('order_id', id),
        supabase.rpc('order_activity', { p_order_id: id }),
      ])
      setAssignedWorkers(aw || [])
      setImages((img || []).filter(i => !i.deleted_at))
      setParts(sp || [])
      setMaterials(mat || [])
      setLogs(log || [])
      if (o.created_by) {
        const { data: cl } = await supabase.rpc('user_label', { p_uid: o.created_by })
        setCreatorLabel(cl || '')
      }

      // العمال المتاحين = عمال المقاول في تخصص الطلب، حاضرين النهارده ومش مشغولين في طلب تاني
      if (o.contractor_id && o.specialty_id) {
        const { data: w } = await supabase.from('workers').select('id, name, work_status')
          .eq('contractor_id', o.contractor_id).eq('specialty_id', o.specialty_id).eq('active', true).neq('work_status', 'busy')
        const assignedIds = new Set((aw || []).map(x => x.worker_id))
        const today = new Date().toISOString().slice(0, 10)
        const { data: bk } = await supabase.rpc('workers_booked_between', { p_from: new Date().toISOString(), p_to: new Date(Date.now() + 3600 * 1000).toISOString() })
        const bookedElsewhere = new Set((Array.isArray(bk) ? bk : []).filter(b => b.order_id !== id).map(b => b.worker_id))
        const candidates = (w || []).filter(x => !assignedIds.has(x.id) && !bookedElsewhere.has(x.id))
        let presentIds = new Set()
        if (candidates.length) {
          const { data: att } = await supabase.from('attendance').select('worker_id')
            .eq('attendance_date', new Date().toISOString().slice(0, 10)).eq('status', 'present')
            .in('worker_id', candidates.map(x => x.id))
          presentIds = new Set((att || []).map(a => a.worker_id))
        }
        setAvailableWorkers(candidates.filter(x => presentIds.has(x.id)))
        setNotPresentWorkers(candidates.filter(x => !presentIds.has(x.id)))
      } else {
        setAvailableWorkers([])
        setNotPresentWorkers([])
      }
    }
    setLoading(false)
  }

  useEffect(() => { load() }, [id])

  async function assignWorker(workerId) {
    const today = new Date().toISOString().slice(0, 10)
    const { error: bErr } = await supabase.rpc('book_workers', { p_order: id, p_workers: [...assignedWorkers.map(a => a.worker_id), workerId], p_slot: new Date().toISOString(), p_kind: 'execution' })
    if (bErr) return alert('خطأ: ' + bErr.message)
    const { error } = await supabase.from('order_workers').insert({ order_id: id, worker_id: workerId })
    if (error) return alert('خطأ: ' + error.message)
    logAction(profile.id, 'worker_assigned', { worker_id: workerId }, id)
    load()
  }

  async function releaseWorker(workerId) {
    await supabase.from('order_workers').update({ released_at: new Date().toISOString() }).eq('order_id', id).eq('worker_id', workerId).is('released_at', null)
    logAction(profile.id, 'worker_released', { worker_id: workerId }, id)
    load()
  }

  // تنبيه التأخير بيتعمل من قاعدة البيانات — هنا بنحدّث الصفحة لما الوقت يخلص
  useEffect(() => {
    if (!order?.deadline_time) return
    const ms = new Date(order.deadline_time) - new Date()
    if (ms <= 0 || ms > 2 ** 31 - 2000) return
    const timer = setTimeout(load, ms + 1000)
    return () => clearTimeout(timer)
  }, [order])

  async function reopenOrder() {
    await supabase.from('orders').update({ stage: 'execution' }).eq('id', id)
    logAction(profile.id, 'order_reopened', {}, id)
    load()
  }

  async function reopenOverdueOrder(newDeadline) {
    const deadlineIso = new Date(newDeadline).toISOString()
    const durationMinutes = Math.round((new Date(newDeadline) - new Date()) / 60000)
    await supabase.from('orders').update({
      deadline_time: deadlineIso,
      planned_duration_minutes: durationMinutes,
    }).eq('id', id)
    logAction(profile.id, 'deadline_extended', { new_deadline: deadlineIso, duration_minutes: durationMinutes }, id)
    load()
  }

  async function downloadAllImages() {
    for (let i = 0; i < images.length; i++) {
      const img = images[i]
      await downloadImageFile(img.url, `order-${fileRef(order)}-${img.kind || img.stage}-${i + 1}.${img.url.split('.').pop()}`)
      if (i < images.length - 1) await new Promise(r => setTimeout(r, 500))
    }
  }

  // تعديل الطلب — للأدمن
  async function updateOrder(fields) {
    const { error } = await supabase.from('orders').update(fields).eq('id', id)
    if (error) return alert('خطأ: ' + error.message)
    logAction(profile.id, 'order_updated', { fields: Object.keys(fields) }, id)
    setShowEditOrder(false)
    load()
  }

  // حذف الطلب — للأدمن
  async function deleteOrder() {
    await supabase.from('orders').delete().eq('id', id)
    logAction(profile.id, 'order_deleted', { order_number: order.order_number })
    window.location.hash = '#/orders'
  }

  if (loading || !order) return <div className="muted" style={{ padding: 20 }}>جارِ التحميل...</div>

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>طلب {refOf(order)} — {order.unit_number}</h1>
          {['admin', 'fm_dispatcher', 'fm_admin'].includes(role) && (
            <button type="button" className="btn btn-ghost btn-sm" style={{ marginBottom: 6 }} onClick={async () => {
              const v = window.prompt('SR NO (رقم التذكرة):', order.sr_no || '')
              if (v === null) return
              const { error } = await supabase.rpc('set_sr_no', { p_order_id: order.id, p_sr: v })
              if (error) return alert(error.message)
              load()
            }}>✏️ {order.sr_no ? 'تعديل SR NO' : 'إضافة SR NO'}</button>
          )}
          <p><Link to="/orders" className="muted">الطلبات</Link> / تفاصيل الطلب</p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <PriorityBadge priority={order.priority} />
          <StageBadge stage={order.stage} status={order.status} />
          <PaymentBadge order={order} />
          {isAdmin && (
            <>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowEditOrder(true)}>✏️ تعديل</button>
              <button className="btn btn-danger btn-sm" onClick={() => setShowDeleteConfirm(true)}>🗑️ حذف</button>
            </>
          )}
        </div>
      </div>

      <DebtBanner order={order} />
      <StageTracker order={order} logs={logs} />
      <PaymentPanel order={order} images={images} onDone={load} />

      <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: 20, alignItems: 'start' }}>
        <div>
          <div className="card card-pad">
            <div className="section-title" style={{ marginTop: 0 }}>بيانات الطلب</div>
            <div className="form-grid" style={{ fontSize: 13.5 }}>
              <div><b>العميل:</b> {order.customer_name}{order.customer_type && <> — {CUSTOMER_TYPES[order.customer_type]}</>}</div>
              <div><b>الهاتف:</b> {order.customer_phone || '—'}</div>
              <div><b>التخصص:</b> {order.specialties?.name || '—'}</div>
              <div><b>المقاول:</b> {order.contractors?.name || '— لم يُسند بعد'}</div>
              <div><b>ميعاد بدء الأعمال:</b> {order.scheduled_at ? new Date(order.scheduled_at).toLocaleString('ar-EG') : '—'}</div>
              <div><b>الموعد النهائي:</b> {order.deadline_time ? new Date(order.deadline_time).toLocaleString('ar-EG') : '—'}{!['completed', 'cancelled'].includes(order.status) && <WorkHoursLeft deadline={order.deadline_time} />}</div>
              <div><b>عدد العمال المطلوب:</b> {order.workers_required} — مخصص: {assignedWorkers.length}</div>
              <div><b>المرحلة عند:</b> {ROLE_LABEL[STAGE_OWNER[order.stage]] || '—'}</div>
              {order.inspection_at && <div><b>ميعاد المعاينة:</b> {new Date(order.inspection_at).toLocaleString('ar-EG')}</div>}
              {order.inspector && <div><b>الفني اللي عاين:</b> {order.inspector.name}</div>}
              {order.earliest_start && <div><b>أقرب ميعاد للتنفيذ:</b> {new Date(order.earliest_start).toLocaleString('ar-EG')}</div>}
              {order.estimated_cost != null && <div><b>التكلفة:</b> {Number(order.estimated_cost).toLocaleString('ar-EG')} ج.م</div>}
              {order.estimated_cost != null && <div><b>الدفع:</b> {PAYMENT_LABELS[order.payment_status]}{order.client_informed ? ' — العميل اتبلغ بالتكلفة' : ''}</div>}
              <div><b>سجّله:</b> {creatorLabel || '—'}</div>
            </div>
            <div style={{ marginTop: 10, fontSize: 13.5 }}><b>وصف المشكلة:</b> {order.problem_description}</div>
            {order.diagnosis && <div style={{ marginTop: 6, fontSize: 13.5 }}><b>التشخيص:</b> {order.diagnosis}</div>}
            {order.parts_needed && <div style={{ marginTop: 6, fontSize: 13.5 }}><b>القطع المطلوبة:</b> {order.parts_needed} — {order.parts_available ? 'متوفرة' : 'لسه هتتوفر'}</div>}
            {order.done_in_inspection && <div className="alert alert-info" style={{ marginTop: 10, marginBottom: 0 }}><b>الشغل اتعمل أثناء المعاينة:</b> {order.execution_notes}</div>}
            {order.delay_reason && <div className="alert alert-amber" style={{ marginTop: 10, marginBottom: 0 }}><b>سبب التأخير:</b> {order.delay_reason}</div>}
            {order.client_note && <div style={{ marginTop: 6, fontSize: 13.5 }}><b>ملاحظة على العميل:</b> {order.client_note}</div>}
            {order.review_note && <div style={{ marginTop: 6, fontSize: 13.5 }}><b>ملاحظة المراجعة:</b> {order.review_note}</div>}
            {order.cancel_reason && <div className="alert alert-bad" style={{ marginTop: 10, marginBottom: 0 }}><b>سبب الإلغاء:</b> {order.cancel_reason}</div>}

            {isAdmin && order.customer_phone && !['closed', 'cancelled'].includes(order.stage) && (
              <div style={{ marginTop: 12 }}>
                <WhatsAppButton
                  small
                  phone={order.customer_phone}
                  label="تحديث حالة الطلب للعميل عبر واتساب"
                  message={order.contractor_id ? WHATSAPP_TEMPLATES.orderAssigned(order) : WHATSAPP_TEMPLATES.orderCreated(order)}
                />
              </div>
            )}

          </div>

          <WorkflowPanel order={order} specialties={specialties} images={images} onDone={load} />

          {/* فورم تعديل الطلب — للأدمن */}
          {isAdmin && showEditOrder && (
            <EditOrderForm order={order} specialties={specialties} onSave={updateOrder} onCancel={() => setShowEditOrder(false)} />
          )}
          {/* تأكيد حذف الطلب — للأدمن */}
          {isAdmin && showDeleteConfirm && (
            <DeleteOrderConfirm order={order} onConfirm={deleteOrder} onCancel={() => setShowDeleteConfirm(false)} />
          )}
          {canAssign && order.contractor_id && (
            <div className="card card-pad" style={{ marginTop: 16 }}>
              <div className="section-title" style={{ marginTop: 0 }}>تخصيص العمال</div>
              {assignedWorkers.length > 0 && (
                <div style={{ marginBottom: 12, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {assignedWorkers.map(aw => (
                    <span key={aw.worker_id} className="badge" style={{ background: 'var(--good-soft)', color: 'var(--good)' }}>
                      {aw.workers?.name}
                      <button onClick={() => releaseWorker(aw.worker_id)} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'inherit', fontWeight: 800, padding: 0, marginInlineStart: 4 }}>×</button>
                    </span>
                  ))}
                </div>
              )}
              {!order.specialty_id ? (
                <div className="alert alert-amber" style={{ marginBottom: 0 }}>
                  حدد تخصص الطلب أولاً علشان يظهر عمال المقاول.
                </div>
              ) : availableWorkers.length === 0 ? (
                <div className="alert alert-bad" style={{ marginBottom: 0 }}>
                  لا يوجد عمال حاضرين ومتاحين النهارده في تخصص {order.specialties?.name} لدى هذا المقاول.
                  {notPresentWorkers.length > 0 && <> يوجد {notPresentWorkers.length} عامل لم يُسجل حضورهم اليوم ({notPresentWorkers.map(w => w.name).join('، ')}) — سجّل حضورهم من صفحة <Link to="/attendance">الحضور</Link>.</>}
                </div>
              ) : (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {availableWorkers.map(w => (
                    <button key={w.id} className="btn btn-sm btn-ghost" onClick={() => assignWorker(w.id)}>+ {w.name}</button>
                  ))}
                </div>
              )}
            </div>
          )}

          {isAdmin && order.deadline_time && new Date(order.deadline_time) < new Date() && !['closed', 'cancelled'].includes(order.stage) && (
            <ReopenOverdueForm order={order} onReopen={reopenOverdueOrder} />
          )}

          {canParts && (
            <PartsMaterials orderId={id} parts={parts} materials={materials} images={images} onChange={load} actorId={profile.id} />
          )}

          {photoStages.length > 0 && !['closed', 'cancelled'].includes(order.stage) && (
            <ImagesPanel orderId={id} stages={photoStages} onChange={load} actorId={profile.id} />
          )}

          {order.status === 'completed' && (
            <div className="card card-pad" style={{ marginTop: 16 }}>
              <div className="section-title" style={{ marginTop: 0 }}>نتيجة الخدمة</div>
              <div style={{ fontSize: 13.5, marginBottom: 8 }}>
                {order.repair_result === 'fully_resolved' && '✅ تم الحل بالكامل'}
                {order.repair_result === 'partially_resolved' && '🟡 تم الحل جزئياً'}
                {order.repair_result === 'needs_revisit' && '🔁 يحتاج زيارة أخرى'}
              </div>
              <div className="muted" style={{ fontSize: 13 }}>{order.execution_notes}</div>
              <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                {isAdmin && <button className="btn btn-ghost btn-sm" onClick={reopenOrder}>إعادة فتح الطلب</button>}
              </div>
            </div>
          )}

          {order.status === 'completed' && isAdmin && (
            <CustomerRatingPanel order={order} />
          )}

          {hasAnyRole(profile?.role, ['admin', 'provider_admin']) && <PendingUploads images={images} onDone={load} />}

          {images.length > 0 && (
            <div className="card card-pad" style={{ marginTop: 16 }}>
              <div className="section-title" style={{ marginTop: 0, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span>الصور والملفات</span>
                <button className="btn btn-ghost btn-sm" onClick={() => downloadAllImages()}>⬇ تنزيل الكل</button>
              </div>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                {images.filter(img => !img.linked_part_id && !img.linked_material_id && (img.review_status || 'approved') === 'approved').map(img => (
                  <div key={img.id} style={{ position: 'relative' }}>
                    <a href={img.url} target="_blank" rel="noreferrer">
                      {img.kind === 'video' ? (
                        <video src={img.url} muted preload="metadata" style={{ width: 90, height: 90, objectFit: 'cover', borderRadius: 8, border: '1px solid var(--line)' }} />
                      ) : img.url.toLowerCase().endsWith('.pdf') ? (
                        <span className="btn btn-ghost btn-sm">📄 PDF</span>
                      ) : (
                        <img src={img.url} alt={img.stage} style={{ width: 90, height: 90, objectFit: 'cover', borderRadius: 8, border: '1px solid var(--line)' }} />
                      )}
                    </a>
                    {img.kind === 'pop' && <div className="muted" style={{ fontSize: 11 }}>إثبات دفع</div>}
                    <button
                      onClick={() => downloadImageFile(img.url, `order-${fileRef(order)}-${img.kind || img.stage}-${img.id}.${img.url.split('.').pop()}`)}
                      style={{ position: 'absolute', bottom: 2, left: 2, background: 'rgba(0,0,0,0.7)', color: 'white', border: 'none', borderRadius: 4, padding: '2px 6px', fontSize: 11, cursor: 'pointer' }}
                      title="تنزيل الصورة"
                    >⬇</button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <StageHistory order={order} logs={logs} workerNames={assignedWorkers.map(a => a.workers?.name).filter(Boolean)} />
      </div>
    </div>
  )
}

// الوقت المتبقي بأيام العمل (يوم العمل = شيفت 8 ساعات من 9 ص لـ 5 م، من غير الإجازات الرسمية)
function WorkHoursLeft({ deadline }) {
  const [hours, setHours] = useState(null)
  useEffect(() => {
    if (!deadline) return
    supabase.rpc('work_hours_between', { p_from: new Date().toISOString(), p_to: deadline })
      .then(({ data, error }) => { if (!error && data != null) setHours(Number(data)) })
  }, [deadline])
  if (hours == null) return null
  const abs = Math.abs(hours)
  const days = Math.floor(abs / 8 + 1e-9)
  const rest = Math.round((abs - days * 8) * 10) / 10
  return (
    <div className={hours >= 0 ? 'muted' : undefined} style={{ fontSize: 12.5, color: hours < 0 ? 'var(--bad)' : undefined }}>
      <span>{hours >= 0 ? 'المتبقي:' : 'متأخر بمقدار:'}</span>{' '}
      {days > 0 && <><b>{days}</b> <span>يوم عمل</span>{rest > 0 && ' + '}</>}
      {(rest > 0 || days === 0) && <><b>{rest}</b> <span>ساعة</span></>}
    </div>
  )
}

function PartsMaterials({ orderId, parts, materials, images, onChange, actorId }) {
  const [part, setPart] = useState({ name: '', quantity: 1, unit: '' })
  const [material, setMaterial] = useState({ name: '', quantity: 1, unit: '' })
  const [uploadingItem, setUploadingItem] = useState(null)

  async function addPart() {
    if (!part.name) return
    await supabase.from('order_spare_parts').insert({ order_id: orderId, ...part })
    setPart({ name: '', quantity: 1, unit: '' })
    onChange()
  }
  async function addMaterial() {
    if (!material.name) return
    await supabase.from('order_materials').insert({ order_id: orderId, ...material })
    setMaterial({ name: '', quantity: 1, unit: '' })
    onChange()
  }

  async function uploadImageForItem(e, itemType, itemId) {
    const picked = e.target.files[0]
    if (!picked) return
    setUploadingItem(itemId)
    const file = await prepareFile(picked)
    const path = `${orderId}/${itemType}-${itemId}-${Date.now()}.${(file.name.split('.').pop() || 'jpg').replace(/[^a-zA-Z0-9]/g, '').slice(0, 5)}`
    const { error: upErr } = await supabase.storage.from('order-images').upload(path, file)
    if (!upErr) {
      const { data } = supabase.storage.from('order-images').getPublicUrl(path)
      const insertData = {
        order_id: orderId,
        stage: 'during',
        url: data.publicUrl,
        uploaded_by: actorId,
      }
      if (itemType === 'part') insertData.linked_part_id = itemId
      if (itemType === 'material') insertData.linked_material_id = itemId
      await supabase.from('order_images').insert(insertData)
      onChange()
    } else {
      alert('فشل رفع الصورة: ' + upErr.message)
    }
    setUploadingItem(null)
  }

  function getItemImages(itemId, isMaterial) {
    if (!images) return []
    return images.filter(img => {
      if (isMaterial) return img.linked_material_id === itemId
      return img.linked_part_id === itemId
    })
  }

  return (
    <div className="card card-pad" style={{ marginTop: 16 }}>
      <div className="section-title" style={{ marginTop: 0 }}>قطع الغيار والخامات</div>
      <div style={{ marginBottom: 14 }}>
        <label style={{ fontWeight: 600, fontSize: 14 }}>قطع الغيار</label>
        {parts.length === 0 && <div className="muted" style={{ fontSize: 13, padding: '4px 0' }}>لا توجد قطع غيار مضافة</div>}
        {parts.map(p => {
          const itemImages = getItemImages(p.id, false)
          return (
            <div key={p.id} style={{ padding: '8px 0', borderBottom: '1px solid var(--line)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontWeight: 500 }}>• {p.name} — {p.quantity} {p.unit}</span>
                <label className="btn btn-ghost btn-sm" style={{ cursor: 'pointer', margin: 0 }}>
                  📷 رفع صورة
                  <input type="file" accept="image/*" style={{ display: 'none' }}
                    onChange={e => uploadImageForItem(e, 'part', p.id)}
                    disabled={uploadingItem === p.id} />
                </label>
                {uploadingItem === p.id && <span className="muted" style={{ fontSize: 12 }}>جارِ الرفع...</span>}
              </div>
              {itemImages.length > 0 && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8, padding: '6px', background: 'var(--bg)', borderRadius: 8 }}>
                  {itemImages.map(img => (
                    <div key={img.id} style={{ position: 'relative' }}>
                      <a href={img.url} target="_blank" rel="noreferrer">
                        <img src={img.url} alt={p.name} style={{ width: 80, height: 80, objectFit: 'cover', borderRadius: 6, border: '1px solid var(--line)' }} />
                      </a>
                      <button
                        onClick={() => downloadImageFile(img.url, `${p.name}-${img.id}.jpg`)}
                        style={{ position: 'absolute', bottom: 2, left: 2, background: 'rgba(0,0,0,0.7)', color: 'white', border: 'none', borderRadius: 4, padding: '2px 6px', fontSize: 11, cursor: 'pointer' }}
                        title="تنزيل الصورة"
                      >⬇</button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )
        })}
        <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
          <input placeholder="اسم القطعة" value={part.name} onChange={e => setPart({ ...part, name: e.target.value })} />
          <input type="number" style={{ width: 70 }} value={part.quantity} onChange={e => setPart({ ...part, quantity: +e.target.value })} />
          <input placeholder="الوحدة" style={{ width: 90 }} value={part.unit} onChange={e => setPart({ ...part, unit: e.target.value })} />
          <button className="btn btn-ghost btn-sm" onClick={addPart}>إضافة</button>
        </div>
      </div>
      <div>
        <label style={{ fontWeight: 600, fontSize: 14 }}>الخامات</label>
        {materials.length === 0 && <div className="muted" style={{ fontSize: 13, padding: '4px 0' }}>لا توجد خامات مضافة</div>}
        {materials.map(m => {
          const itemImages = getItemImages(m.id, true)
          return (
            <div key={m.id} style={{ padding: '8px 0', borderBottom: '1px solid var(--line)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontWeight: 500 }}>• {m.name} — {m.quantity} {m.unit}</span>
                <label className="btn btn-ghost btn-sm" style={{ cursor: 'pointer', margin: 0 }}>
                  📷 رفع صورة
                  <input type="file" accept="image/*" style={{ display: 'none' }}
                    onChange={e => uploadImageForItem(e, 'material', m.id)}
                    disabled={uploadingItem === m.id} />
                </label>
                {uploadingItem === m.id && <span className="muted" style={{ fontSize: 12 }}>جارِ الرفع...</span>}
              </div>
              {itemImages.length > 0 && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8, padding: '6px', background: 'var(--bg)', borderRadius: 8 }}>
                  {itemImages.map(img => (
                    <div key={img.id} style={{ position: 'relative' }}>
                      <a href={img.url} target="_blank" rel="noreferrer">
                        <img src={img.url} alt={m.name} style={{ width: 80, height: 80, objectFit: 'cover', borderRadius: 6, border: '1px solid var(--line)' }} />
                      </a>
                      <button
                        onClick={() => downloadImageFile(img.url, `${m.name}-${img.id}.jpg`)}
                        style={{ position: 'absolute', bottom: 2, left: 2, background: 'rgba(0,0,0,0.7)', color: 'white', border: 'none', borderRadius: 4, padding: '2px 6px', fontSize: 11, cursor: 'pointer' }}
                        title="تنزيل الصورة"
                      >⬇</button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )
        })}
        <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
          <input placeholder="اسم الخامة" value={material.name} onChange={e => setMaterial({ ...material, name: e.target.value })} />
          <input type="number" style={{ width: 70 }} value={material.quantity} onChange={e => setMaterial({ ...material, quantity: +e.target.value })} />
          <input placeholder="الوحدة" style={{ width: 90 }} value={material.unit} onChange={e => setMaterial({ ...material, unit: e.target.value })} />
          <button className="btn btn-ghost btn-sm" onClick={addMaterial}>إضافة</button>
        </div>
      </div>
    </div>
  )
}

const PHOTO_LABELS = { before: 'صورة المعاينة', during: 'أثناء التنفيذ', after: 'بعد انتهاء العمل (مطلوبة)' }

function ImagesPanel({ orderId, stages, onChange, actorId }) {
  const [uploading, setUploading] = useState(false)

  async function upload(e, stage) {
    const file = e.target.files[0]
    if (!file) return
    setUploading(true)
    const err = await uploadOrderFile(orderId, file, { stage, actorId })
    if (err) alert('فشل رفع الصورة: ' + err)
    else onChange()
    setUploading(false)
  }

  return (
    <div className="card card-pad" style={{ marginTop: 16 }}>
      <div className="section-title" style={{ marginTop: 0 }}>رفع الصور</div>
      <div className="form-grid cols-3">
        {stages.map(s => (
          <div className="field" key={s}><label>{PHOTO_LABELS[s]}</label><input type="file" accept="image/*" onChange={e => upload(e, s)} disabled={uploading} /></div>
        ))}
      </div>
      {uploading && <div className="muted" style={{ fontSize: 12.5 }}>جارِ الرفع...</div>}
    </div>
  )
}

function ReopenOverdueForm({ order, onReopen }) {
  const [newDeadline, setNewDeadline] = useState('')
  const [saving, setSaving] = useState(false)

  const now = new Date()
  const minDatetime = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}T${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`

  async function handleReopen() {
    if (!newDeadline) return
    setSaving(true)
    await onReopen(newDeadline)
    setSaving(false)
  }

  return (
    <div className="card card-pad" style={{ marginTop: 16, border: '2px solid var(--bad)' }}>
      <div className="section-title" style={{ marginTop: 0 }}>⚠️ الطلب متأخر عن الموعد</div>
      <div style={{ fontSize: 13.5, marginBottom: 10 }}>
        <div>الموعد النهائي كان: <b>{order.deadline_time ? new Date(order.deadline_time).toLocaleString('ar-EG') : '—'}</b></div>
        <div style={{ color: 'var(--bad)', fontWeight: 600 }}>تجاوز الموعد منذ {Math.round((now - new Date(order.deadline_time)) / 60000)} دقيقة</div>
      </div>
      <div className="field">
        <label>⏰ الموعد الجديد للطلب</label>
        <input type="datetime-local" value={newDeadline} min={minDatetime}
          onChange={e => setNewDeadline(e.target.value)} style={{ maxWidth: 300 }} />
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        <button className="btn btn-primary" disabled={!newDeadline || saving} onClick={handleReopen}>
          {saving ? 'جارِ الحفظ...' : '🔄 إعادة فتح الطلب بالموعد الجديد'}
        </button>
      </div>
    </div>
  )
}

// تحويل التاريخ لقيمة datetime-local بالتوقيت المحلي
function toLocalInput(iso) {
  const d = new Date(iso)
  const pad = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function EditOrderForm({ order, specialties, onSave, onCancel }) {
  const [form, setForm] = useState({
    unit_number: order.unit_number || '',
    customer_name: order.customer_name || '',
    customer_phone: order.customer_phone || '',
    problem_description: order.problem_description || '',
    priority: order.priority || '2',
    stage: order.stage,
    workers_required: order.workers_required || 1,
    specialty_id: order.specialty_id || '',
    deadline_time: order.deadline_time ? toLocalInput(order.deadline_time) : '',
  })
  const initialDeadline = order.deadline_time ? toLocalInput(order.deadline_time) : ''
  const [saving, setSaving] = useState(false)

  async function handleSave() {
    setSaving(true)
    const update = {
      unit_number: form.unit_number,
      customer_name: form.customer_name,
      customer_phone: form.customer_phone || null,
      problem_description: form.problem_description,
      priority: form.priority,
      stage: form.stage,
      workers_required: form.workers_required,
      specialty_id: form.specialty_id || null,
    }
    // نبعت الموعد النهائي بس لو المشرف غيّره بإيده (غير كده بيتحسب تلقائي من الأولوية)
    if (form.deadline_time && form.deadline_time !== initialDeadline) update.deadline_time = new Date(form.deadline_time).toISOString()
    await onSave(update)
    setSaving(false)
  }

  return (
    <div className="card card-pad" style={{ marginTop: 16, border: '2px solid var(--brand)' }}>
      <div className="section-title" style={{ marginTop: 0 }}>✏️ تعديل الطلب</div>
      <div className="form-grid">
        <div className="field"><label>رقم الوحدة</label><input value={form.unit_number} onChange={e => setForm({...form, unit_number: e.target.value})} /></div>
        <div className="field"><label>اسم العميل</label><input value={form.customer_name} onChange={e => setForm({...form, customer_name: e.target.value})} /></div>
      </div>
      <div className="form-grid">
        <div className="field"><label>هاتف العميل</label><input value={form.customer_phone} onChange={e => setForm({...form, customer_phone: e.target.value})} /></div>
        <div className="field"><label>الأولوية</label>
          <select value={form.priority} onChange={e => setForm({...form, priority: e.target.value})}>
            {PRIORITY_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </div>
      </div>
      <div className="form-grid">
        <div className="field"><label>المرحلة</label>
          <select value={form.stage} onChange={e => setForm({...form, stage: e.target.value})}>
            {Object.entries(STAGE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        <div className="field"><label>عدد العمال المطلوب</label>
          <input type="number" min={1} max={20} value={form.workers_required} onChange={e => setForm({...form, workers_required: +e.target.value})} />
        </div>
      </div>
      <div className="field"><label>التخصص</label>
        <select value={form.specialty_id} onChange={e => setForm({...form, specialty_id: e.target.value})}>
          <option value="">— لم يُحدد</option>
          {specialties.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </div>
      <div className="field"><label>الموعد النهائي (بيتحسب تلقائي من الأولوية — غيّره بس لو عايز تمديد يدوي)</label>
        <input type="datetime-local" value={form.deadline_time} onChange={e => setForm({...form, deadline_time: e.target.value})} />
      </div>
      <div className="field"><label>وصف المشكلة</label>
        <textarea rows={3} value={form.problem_description} onChange={e => setForm({...form, problem_description: e.target.value})} />
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        <button className="btn btn-primary" onClick={handleSave} disabled={saving}>{saving ? 'جارِ الحفظ...' : '💾 حفظ التعديلات'}</button>
        <button className="btn btn-ghost" onClick={onCancel}>إلغاء</button>
      </div>
    </div>
  )
}

function DeleteOrderConfirm({ order, onConfirm, onCancel }) {
  const [saving, setSaving] = useState(false)
  const [confirmText, setConfirmText] = useState('')

  async function handleDelete() {
    setSaving(true)
    await onConfirm()
    setSaving(false)
  }

  return (
    <div className="card card-pad" style={{ marginTop: 16, border: '2px solid var(--bad)' }}>
      <div className="section-title" style={{ marginTop: 0, color: 'var(--bad)' }}>🗑️ حذف الطلب</div>
      <div className="alert alert-bad" style={{ marginBottom: 12 }}>
        هل أنت متأكد من حذف طلب <b>{refOf(order)}</b> ({order.unit_number})؟
        <br />هذا الإجراء لا يمكن التراجع عنه!
      </div>
      <div className="field">
        <label>اكتب <b>حذف</b> للتأكيد</label>
        <input value={confirmText} onChange={e => setConfirmText(e.target.value)} placeholder="حذف" style={{ maxWidth: 200 }} />
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        <button className="btn btn-danger" disabled={confirmText !== 'حذف' || saving} onClick={handleDelete}>
          {saving ? 'جارِ الحذف...' : '🗑️ حذف الطلب نهائياً'}
        </button>
        <button className="btn btn-ghost" onClick={onCancel}>إلغاء</button>
      </div>
    </div>
  )
}

function CustomerRatingPanel({ order }) {
  const [rating, setRating] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    supabase.from('order_ratings').select('*').eq('order_id', order.id).maybeSingle().then(({ data }) => {
      setRating(data)
      setLoading(false)
    })
  }, [order.id])

  const ratingUrl = `${RATING_BASE_URL}/rate/${order.rating_token}`

  return (
    <div className="card card-pad" style={{ marginTop: 16 }}>
      <div className="section-title" style={{ marginTop: 0 }}>تقييم العميل</div>
      {loading && <div className="muted" style={{ fontSize: 13 }}>جارِ التحميل...</div>}

      {!loading && rating && (
        <div>
          <div style={{ fontSize: 20, color: 'var(--amber)', letterSpacing: 3 }}>
            {'★'.repeat(rating.rating)}{'☆'.repeat(5 - rating.rating)}
          </div>
          {rating.comment && <div className="muted" style={{ fontSize: 13, marginTop: 6 }}>"{rating.comment}"</div>}
          <div className="muted" style={{ fontSize: 11.5, marginTop: 6 }}>{new Date(rating.created_at).toLocaleString('ar-EG')}</div>
        </div>
      )}

      {!loading && !rating && (
        <div>
          <p className="muted" style={{ fontSize: 13, marginBottom: 10 }}>لم يقيّم العميل الخدمة بعد. ابعتله رابط التقييم:</p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            {order.customer_phone ? (
              <WhatsAppButton small phone={order.customer_phone} label="إرسال رابط التقييم عبر واتساب" message={WHATSAPP_TEMPLATES.ratingRequest(order, ratingUrl)} />
            ) : (
              <span className="muted" style={{ fontSize: 12.5 }}>لا يوجد رقم هاتف مسجل للعميل</span>
            )}
            <button className="btn btn-ghost btn-sm" onClick={() => { navigator.clipboard.writeText(ratingUrl); alert('تم نسخ الرابط') }}>نسخ الرابط</button>
          </div>
        </div>
      )}
    </div>
  )
}


// تحذير مديونيات الوحدة (لموظفي المكتب بس — الـ RPC بترجّع فاضي لغيرهم)
function DebtBanner({ order }) {
  const [debts, setDebts] = useState([])
  useEffect(() => {
    if (!order?.unit_number) return
    supabase.rpc('unit_debts_for', { p_unit: order.unit_number }).then(({ data }) => setDebts(Array.isArray(data) ? data : []))
  }, [order?.unit_number, order?.id])
  if (!debts.length) return null
  return (
    <>
      {order.debt_note && <div className="alert alert-amber" style={{ marginBottom: 8 }}>شرح الموظف لطلب الوحدة المديونة: {order.debt_note}{order.debt_decision_note ? ` — قرار الأدمن: ${order.debt_decision_note}` : ''}</div>}
      <DebtTable debts={debts} />
    </>
  )
}
