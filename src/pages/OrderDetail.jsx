import React, { useEffect, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import { supabase, logAction, sendNotification } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import { StatusBadge, PriorityBadge, PRIORITY_OPTIONS } from '../components/Badges'
import WhatsAppButton from '../components/WhatsAppButton'
import { WHATSAPP_TEMPLATES } from '../lib/whatsapp'

// على GitHub Pages الروابط بتمشي بـ # (HashRouter)
const RATING_BASE_URL = window.location.origin + window.location.pathname.replace(/\/$/, '') + '/#'

const STOP_REASONS = ['انتظار قطعة غيار', 'انتظار خامة', 'عدم توفر العمال', 'عدم توفر العميل', 'انتظار موافقة', 'مشكلة فنية', 'الحاجة إلى تخصص آخر', 'سبب آخر']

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
  const isContractor = profile?.role === 'contractor'
  const [order, setOrder] = useState(null)
  const [contractors, setContractors] = useState([])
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
  const canManage = isAdmin || (isContractor && order?.contractor_id === profile.contractor_id)

  async function load() {
    setLoading(true)
    const [{ data: o }, { data: sp }] = await Promise.all([
      supabase.from('orders').select('*, specialties(name, low_capacity_threshold), contractors(name)').eq('id', id).single(),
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
      setImages(img || [])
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
        const candidates = (w || []).filter(x => !assignedIds.has(x.id))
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
    if (isAdmin) {
      let c
      if (o?.specialty_id) {
        const { data } = await supabase.from('contractor_specialties').select('contractors(id, name)').eq('specialty_id', o.specialty_id)
        c = (data || []).map(x => x.contractors)
      } else {
        const { data } = await supabase.from('contractors').select('id, name').order('name')
        c = data || []
      }
      setContractors(c)
    }
    setLoading(false)
  }

  useEffect(() => { load() }, [id])

  async function assignContractor(contractorId) {
    await supabase.from('orders').update({ contractor_id: contractorId, status: 'assigned' }).eq('id', id)
    logAction(profile.id, 'order_assigned_to_contractor', { contractor_id: contractorId }, id)
    // إشعار + واتساب للمقاول
    const [{ data: contractorProfile }, { data: contractorData }] = await Promise.all([
      supabase.from('profiles').select('id, phone').eq('contractor_id', contractorId).eq('role', 'contractor').single(),
      supabase.from('contractors').select('phone').eq('id', contractorId).single(),
    ])
    const contractorPhone = contractorProfile?.phone || contractorData?.phone
    if (contractorProfile) {
      const msg = `📋 طلب جديد #${order.order_number} (${order.unit_number}) مُسند إليك. يرجى المعاينة الميدانية.`
      sendNotification(contractorProfile.id, msg, id, 'order_assigned', contractorPhone)
    }
    load()
  }

  async function assignWorker(workerId) {
    await supabase.from('order_workers').insert({ order_id: id, worker_id: workerId })
    await supabase.from('workers').update({ work_status: 'busy' }).eq('id', workerId)
    const required = order.workers_required || 1
    const newlyAssignedCount = assignedWorkers.length + 1
    // الطلب المجدول تفضل حالته "مجدول" حتى يبدأ التنفيذ يدوياً
    if (order.status !== 'scheduled') {
      if (newlyAssignedCount >= required && order.status !== 'in_progress') {
        await supabase.from('orders').update({ status: 'in_progress' }).eq('id', id)
      } else if (order.status === 'assigned') {
        await supabase.from('orders').update({ status: 'awaiting_workers' }).eq('id', id)
      }
    }
    logAction(profile.id, 'worker_assigned', { worker_id: workerId }, id)
    load()
  }

  async function releaseWorker(workerId) {
    await supabase.from('order_workers').update({ released_at: new Date().toISOString() }).eq('order_id', id).eq('worker_id', workerId).is('released_at', null)
    await supabase.from('workers').update({ work_status: 'available' }).eq('id', workerId)
    logAction(profile.id, 'worker_released', { worker_id: workerId }, id)
    load()
  }

  async function stopOrder(reason, detail) {
    await supabase.from('orders').update({ status: 'stopped', stop_reason: reason, stop_reason_detail: detail, stopped_at: new Date().toISOString() }).eq('id', id)
    logAction(profile.id, 'order_stopped', { reason, detail }, id)
    load()
  }

  async function resumeOrder() {
    await supabase.from('orders').update({ status: 'in_progress', stop_reason: null, stop_reason_detail: null, stopped_at: null }).eq('id', id)
    logAction(profile.id, 'order_resumed', {}, id)
    load()
  }

  // تحديد موعد التنفيذ — المقاول (أو الأدمن) يختار الموعد وتفضل الحالة "مجدول"
  async function scheduleOrder(appointmentLocal, durationMinutes) {
    const start = new Date(appointmentLocal)
    const duration = Number(durationMinutes) || order.planned_duration_minutes || 480
    // الموعد النهائي ثابت من الأولوية — تحديد موعد الزيارة مابيغيروش
    await supabase.from('orders').update({
      status: 'scheduled',
      scheduled_at: start.toISOString(),
      planned_duration_minutes: duration,
    }).eq('id', id)
    logAction(profile.id, 'order_scheduled', { scheduled_at: start.toISOString(), duration_minutes: duration }, id)
    // لو الأدمن هو اللي حدد الموعد، نبعت إشعار للمقاول
    if (isAdmin && order.contractor_id) {
      const [{ data: cp }, { data: cd }] = await Promise.all([
        supabase.from('profiles').select('id, phone').eq('contractor_id', order.contractor_id).eq('role', 'contractor').single(),
        supabase.from('contractors').select('phone').eq('id', order.contractor_id).single(),
      ])
      const phone = cp?.phone || cd?.phone
      if (cp) sendNotification(cp.id, `📅 تم تحديد موعد طلب #${order.order_number} (${order.unit_number}) يوم ${start.toLocaleString('ar-EG')}`, id, 'order_scheduled', phone)
    }
    load()
  }

  // بدء التنفيذ الفعلي — تحويل الحالة من "مجدول" إلى "قيد التنفيذ"
  async function startWork() {
    await supabase.from('orders').update({ status: 'in_progress', start_time: new Date().toISOString() }).eq('id', id)
    logAction(profile.id, 'order_started', { scheduled_at: order.scheduled_at }, id)
    load()
  }

  // تنبيه لو الوقت خلص — الطلب بيفضل شغال بس بنبعت إشعار
  useEffect(() => {
    if (!order || order.status === 'completed' || !order.deadline_time) return
    const deadline = new Date(order.deadline_time)
    const now = new Date()
    if (deadline < now) {
      // الوقت خلص — ننبه المقاول بس من غير تغيير الحالة
      const notifiedKey = `overdue_notified_${id}`
      if (!sessionStorage.getItem(notifiedKey)) {
        sessionStorage.setItem(notifiedKey, '1')
        const msg = assignedWorkers.length > 0
          ? `⏰ انتهى الوقت المحدد لطلب #${order.order_number} (${order.unit_number})! يرجى إنهاء العمل.`
          : `⏰ انتهى الوقت المحدد لطلب #${order.order_number} (${order.unit_number}).لم يبدأ العمل بعد.`
        if (order.contractor_id) {
          Promise.all([
            supabase.from('profiles').select('id, phone').eq('contractor_id', order.contractor_id).eq('role', 'contractor').single(),
            supabase.from('contractors').select('phone').eq('id', order.contractor_id).single(),
          ]).then(([{ data: cp }, { data: cd }]) => {
            const phone = cp?.phone || cd?.phone
            if (cp) sendNotification(cp.id, msg, id, 'deadline_passed', phone)
          })
        }
        sendNotification(profile?.id, msg, id, 'deadline_passed', profile?.phone)
        logAction(profile?.id, 'deadline_passed', { deadline_time: order.deadline_time, workers_assigned: assignedWorkers.length }, id)
      }
    } else {
      const timer = setTimeout(() => load(), deadline.getTime() - now.getTime() + 1000)
      return () => clearTimeout(timer)
    }
  }, [order])

  async function closeOrder(payload) {
    const now = new Date().toISOString()
    // تحرير كل العمال المتبقين
    for (const w of assignedWorkers) {
      await supabase.from('order_workers').update({ released_at: now }).eq('order_id', id).eq('worker_id', w.worker_id).is('released_at', null)
      await supabase.from('workers').update({ work_status: 'available' }).eq('id', w.worker_id)
    }
    const isOverdue = order.deadline_time && new Date(order.deadline_time) < new Date()
    await supabase.from('orders').update({
      status: 'completed',
      actual_end_time: now,
      closed_at: now,
      execution_notes: payload.execution_notes,
      repair_result: payload.repair_result,
      final_price: payload.final_price || null,
    }).eq('id', id)
    logAction(profile.id, 'order_closed', { repair_result: payload.repair_result, was_overdue: isOverdue }, id)
    load()
  }

  async function reopenOrder() {
    await supabase.from('orders').update({ status: 'in_progress', closed_at: null, reopen_count: (order.reopen_count || 0) + 1 }).eq('id', id)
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
    // مسح التنبيه القديم عشان لو الوقت خلص تاني ينبه تاني
    sessionStorage.removeItem(`overdue_notified_${id}`)
    // إشعار + واتساب للمقاول
    if (order.contractor_id) {
      const [{ data: cp }, { data: cd }] = await Promise.all([
        supabase.from('profiles').select('id, phone').eq('contractor_id', order.contractor_id).eq('role', 'contractor').single(),
        supabase.from('contractors').select('phone').eq('id', order.contractor_id).single(),
      ])
      const phone = cp?.phone || cd?.phone
      if (cp) sendNotification(cp.id, `⏰ تم تمديد مهلة طلب #${order.order_number} (${order.unit_number}) حتى ${new Date(deadlineIso).toLocaleString('ar-EG')}`, id, 'deadline_extended', phone)
    }
    load()
  }

  async function downloadAllImages() {
    for (let i = 0; i < images.length; i++) {
      const img = images[i]
      await downloadImageFile(img.url, `order-${order.order_number}-${img.stage}-${i + 1}.jpg`)
      if (i < images.length - 1) await new Promise(r => setTimeout(r, 500))
    }
  }

  // تعديل الطلب — للأدمن
  async function updateOrder(fields) {
    await supabase.from('orders').update(fields).eq('id', id)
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

  // تعديل عدد العمال المطلوب — للمقاول
  async function updateWorkersRequired(count) {
    await supabase.from('orders').update({ workers_required: count }).eq('id', id)
    logAction(profile.id, 'workers_required_updated', { workers_required: count }, id)
    load()
  }

  if (loading || !order) return <div className="muted" style={{ padding: 20 }}>جارِ التحميل...</div>

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>طلب #{order.order_number} — {order.unit_number}</h1>
          <p><Link to="/orders" className="muted">الطلبات</Link> / تفاصيل الطلب</p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <PriorityBadge priority={order.priority} />
          <StatusBadge status={order.status} />
          {isAdmin && (
            <>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowEditOrder(true)}>✏️ تعديل</button>
              <button className="btn btn-danger btn-sm" onClick={() => setShowDeleteConfirm(true)}>🗑️ حذف</button>
            </>
          )}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: 20, alignItems: 'start' }}>
        <div>
          <div className="card card-pad">
            <div className="section-title" style={{ marginTop: 0 }}>بيانات الطلب</div>
            <div className="form-grid" style={{ fontSize: 13.5 }}>
              <div><b>العميل:</b> {order.customer_name}</div>
              <div><b>الهاتف:</b> {order.customer_phone || '—'}</div>
              <div><b>التخصص:</b> {order.specialties?.name}</div>
              <div><b>المقاول:</b> {order.contractors?.name || '— لم يُسند بعد'}</div>
              <div><b>موعد التنفيذ:</b> {order.scheduled_at ? new Date(order.scheduled_at).toLocaleString('ar-EG') : '—'}</div>
              <div><b>الموعد النهائي:</b> {order.deadline_time ? new Date(order.deadline_time).toLocaleString('ar-EG') : '—'}{order.status !== 'completed' && <WorkHoursLeft deadline={order.deadline_time} />}</div>
              <div><b>عدد العمال المطلوب:</b> {order.workers_required} — مخصص: {assignedWorkers.length}</div>
              <div><b>سجّله:</b> {creatorLabel || '—'}</div>
            </div>
            <div style={{ marginTop: 10, fontSize: 13.5 }}><b>وصف المشكلة:</b> {order.problem_description}</div>

            {isAdmin && order.customer_phone && ['new', 'assigned', 'scheduled', 'awaiting_workers', 'in_progress'].includes(order.status) && (
              <div style={{ marginTop: 12 }}>
                <WhatsAppButton
                  small
                  phone={order.customer_phone}
                  label="تحديث حالة الطلب للعميل عبر واتساب"
                  message={order.contractor_id ? WHATSAPP_TEMPLATES.orderAssigned(order) : WHATSAPP_TEMPLATES.orderCreated(order)}
                />
              </div>
            )}

            {isAdmin && !order.contractor_id && (
              <div style={{ marginTop: 14 }}>
                <label>إسناد الطلب لمقاول</label>
                <select onChange={e => e.target.value && assignContractor(e.target.value)} defaultValue="">
                  <option value="">اختر مقاولاً...</option>
                  {contractors.map(c => c && <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
            )}
          </div>

          {/* فورم المعاينة الميدانية — للمقاول لما الطلب مёخصصلوش تخصص */}
          {/* فورم تعديل الطلب — للأدمن */}
          {isAdmin && showEditOrder && (
            <EditOrderForm order={order} specialties={specialties} onSave={updateOrder} onCancel={() => setShowEditOrder(false)} />
          )}
          {/* تأكيد حذف الطلب — للأدمن */}
          {isAdmin && showDeleteConfirm && (
            <DeleteOrderConfirm order={order} onConfirm={deleteOrder} onCancel={() => setShowDeleteConfirm(false)} />
          )}
          {/* فورم المعاينة الميدانية — للمقاول */}
          {isContractor && order.contractor_id === profile.contractor_id && !order.specialty_id && order.status === 'assigned' && (
            <InspectionForm order={order} specialties={specialties} onDone={load} />
          )}

          {canManage && order.contractor_id && ['assigned', 'scheduled', 'awaiting_workers', 'in_progress'].includes(order.status) && (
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
                  {isAdmin ? 'حدد تخصص الطلب أولاً (من زر ✏️ تعديل) علشان يظهر عمال المقاول.' : 'حدد التخصص في المعاينة الميدانية أولاً علشان يظهر العمال.'}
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
              {/* تعديل عدد العمال — للمقاول فقط */}
              {isContractor && order.contractor_id === profile.contractor_id && (
                <WorkersRequiredEditor order={order} onUpdate={updateWorkersRequired} />
              )}
            </div>
          )}

          {canManage && order.contractor_id && ['assigned', 'scheduled', 'awaiting_workers'].includes(order.status) && (
            <ScheduleForm order={order} onSchedule={scheduleOrder} />
          )}

          {canManage && order.status === 'scheduled' && (
            <div className="card card-pad" style={{ marginTop: 16 }}>
              <div className="section-title" style={{ marginTop: 0 }}>▶ بدء التنفيذ</div>
              <div className="muted" style={{ fontSize: 13, marginBottom: 10 }}>
                {order.scheduled_at ? `الموعد المحدد: ${new Date(order.scheduled_at).toLocaleString('ar-EG')}` : 'لم يتم تحديد موعد بعد.'}
                {' '}— عند بدء التنفيذ تتحول حالة الطلب إلى «قيد التنفيذ».
              </div>
              <button className="btn btn-primary" onClick={startWork}>▶ بدء التنفيذ الآن</button>
            </div>
          )}

          {canManage && order.status === 'in_progress' && (
            <StopForm onStop={stopOrder} />
          )}
          {canManage && order.status === 'stopped' && (
            <div className="card card-pad" style={{ marginTop: 16 }}>
              <div className="alert alert-amber" style={{ marginBottom: 12 }}>سبب التوقف: {order.stop_reason} {order.stop_reason_detail && `— ${order.stop_reason_detail}`}</div>
              <button className="btn btn-primary" onClick={resumeOrder}>استئناف التنفيذ</button>
            </div>
          )}

          {isAdmin && order.deadline_time && new Date(order.deadline_time) < new Date() && !['completed', 'overdue'].includes(order.status) && (
            <ReopenOverdueForm order={order} onReopen={reopenOverdueOrder} />
          )}

          {canManage && ['in_progress', 'stopped'].includes(order.status) && (
            <PartsMaterials orderId={id} parts={parts} materials={materials} images={images} onChange={load} actorId={profile.id} />
          )}

          {/* أسعار المقاول — يملأها المقاول بس */}
          {isContractor && order.contractor_id === profile.contractor_id && ['scheduled', 'awaiting_workers', 'in_progress', 'stopped'].includes(order.status) && (
            <ContractorPrices orderId={id} order={order} onChange={load} />
          )}

          {canManage && ['assigned', 'scheduled', 'awaiting_workers', 'in_progress', 'stopped'].includes(order.status) && (
            <ImagesPanel orderId={id} images={images} onChange={load} actorId={profile.id} />
          )}

          {/* فورم الإغلاق — للأدمن بس */}
          {isAdmin && ['in_progress', 'stopped'].includes(order.status) && (
            <CloseForm hasAfterImage={images.some(i => i.stage === 'after')} onClose={closeOrder} order={order} />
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

          {images.length > 0 && (
            <div className="card card-pad" style={{ marginTop: 16 }}>
              <div className="section-title" style={{ marginTop: 0, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span>الصور</span>
                <button className="btn btn-ghost btn-sm" onClick={() => downloadAllImages()}>⬇ تنزيل الكل</button>
              </div>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                {images.filter(img => !img.linked_part_id && !img.linked_material_id).map(img => (
                  <div key={img.id} style={{ position: 'relative' }}>
                    <a href={img.url} target="_blank" rel="noreferrer">
                      <img src={img.url} alt={img.stage} style={{ width: 90, height: 90, objectFit: 'cover', borderRadius: 8, border: '1px solid var(--line)' }} />
                    </a>
                    <button
                      onClick={() => downloadImageFile(img.url, `order-${order.order_number}-${img.stage}-${img.id}.jpg`)}
                      style={{ position: 'absolute', bottom: 2, left: 2, background: 'rgba(0,0,0,0.7)', color: 'white', border: 'none', borderRadius: 4, padding: '2px 6px', fontSize: 11, cursor: 'pointer' }}
                      title="تنزيل الصورة"
                    >⬇</button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="card card-pad">
          <div className="section-title" style={{ marginTop: 0 }}>سجل العمليات</div>
          <div className="timeline">
            {logs.length === 0 && <div className="muted" style={{ fontSize: 13 }}>لا توجد أحداث بعد</div>}
            {logs.map(l => (
              <div key={l.id} className="timeline-item">
                <div className="t">{new Date(l.created_at).toLocaleString('ar-EG')}</div>
                {l.actor_label && <div className="a">{l.actor_label}</div>}
                <div className="d">{describeAction(l.action, l.details)}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

function describeAction(action, details) {
  const map = {
    order_created: 'تم إنشاء الطلب',
    order_assigned_to_contractor: 'تم إسناد الطلب لمقاول',
    order_scheduled: `تم تحديد موعد التنفيذ${details?.scheduled_at ? ' — ' + new Date(details.scheduled_at).toLocaleString('ar-EG') : ''}`,
    order_started: 'تم بدء تنفيذ الطلب',
    worker_assigned: 'تم تخصيص عامل للطلب',
    worker_released: 'تم تحرير عامل من الطلب',
    order_stopped: `تم إيقاف الطلب${details?.reason ? ' — ' + details.reason : ''}`,
    order_resumed: 'تم استئناف التنفيذ',
    order_closed: 'تم إغلاق الطلب',
    order_reopened: 'تم إعادة فتح الطلب',
  }
  return map[action] || action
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

function ScheduleForm({ order, onSchedule }) {
  const [appointment, setAppointment] = useState(
    order.scheduled_at ? new Date(new Date(order.scheduled_at).getTime() - new Date(order.scheduled_at).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : ''
  )
  const [duration, setDuration] = useState(order.planned_duration_minutes || 480)
  const [saving, setSaving] = useState(false)

  const now = new Date()
  const pad = n => String(n).padStart(2, '0')
  const minDatetime = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T00:00`

  const preview = appointment ? new Date(new Date(appointment).getTime() + (Number(duration) || 0) * 60000) : null

  async function handleSave() {
    if (!appointment) return
    setSaving(true)
    await onSchedule(appointment, duration)
    setSaving(false)
  }

  return (
    <div className="card card-pad" style={{ marginTop: 16, border: '2px solid var(--brand)' }}>
      <div className="section-title" style={{ marginTop: 0 }}>📅 تحديد موعد التنفيذ</div>
      {order.scheduled_at && (
        <div className="alert alert-amber" style={{ marginBottom: 12 }}>
          الموعد الحالي: <b>{new Date(order.scheduled_at).toLocaleString('ar-EG')}</b> — يمكنك تعديله.
        </div>
      )}
      <div className="form-grid">
        <div className="field">
          <label>موعد الزيارة / التنفيذ</label>
          <input type="datetime-local" value={appointment} min={minDatetime}
            onChange={e => setAppointment(e.target.value)} />
        </div>
        <div className="field">
          <label>المدة المتوقعة (بالدقائق)</label>
          <input type="number" min={15} step={15} value={duration}
            onChange={e => setDuration(e.target.value)} />
        </div>
      </div>
      {preview && (
        <div className="muted" style={{ fontSize: 13, marginBottom: 10 }}>
          نهاية التنفيذ المتوقعة: <b>{preview.toLocaleString('ar-EG')}</b>
        </div>
      )}
      {order.deadline_time && (
        <div className="muted" style={{ fontSize: 13, marginBottom: 10 }}>
          الموعد النهائي للطلب (حسب الأولوية): <b>{new Date(order.deadline_time).toLocaleString('ar-EG')}</b>
        </div>
      )}
      <button className="btn btn-primary" disabled={!appointment || saving} onClick={handleSave}>
        {saving ? 'جارِ الحفظ...' : '📅 حفظ الموعد (تبقى الحالة: مجدول)'}
      </button>
    </div>
  )
}

function StopForm({ onStop }) {
  const [reason, setReason] = useState('')
  const [detail, setDetail] = useState('')
  return (
    <div className="card card-pad" style={{ marginTop: 16 }}>
      <div className="section-title" style={{ marginTop: 0 }}>إيقاف الطلب</div>
      <div className="field"><label>سبب التوقف</label>
        <select value={reason} onChange={e => setReason(e.target.value)}>
          <option value="">اختر سبباً...</option>
          {STOP_REASONS.map(r => <option key={r} value={r}>{r}</option>)}
        </select>
      </div>
      {reason === 'سبب آخر' && <div className="field"><label>تفاصيل السبب</label><textarea rows={2} value={detail} onChange={e => setDetail(e.target.value)} /></div>}
      <button className="btn btn-danger" disabled={!reason} onClick={() => onStop(reason, detail)}>إيقاف الطلب</button>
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
    const file = e.target.files[0]
    if (!file) return
    setUploadingItem(itemId)
    const path = `${orderId}/${itemType}-${itemId}-${Date.now()}-${file.name}`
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

function ImagesPanel({ orderId, images, onChange, actorId }) {
  const [uploading, setUploading] = useState(false)

  async function upload(e, stage) {
    const file = e.target.files[0]
    if (!file) return
    setUploading(true)
    const path = `${orderId}/${stage}-${Date.now()}-${file.name}`
    const { error: upErr } = await supabase.storage.from('order-images').upload(path, file)
    if (!upErr) {
      const { data } = supabase.storage.from('order-images').getPublicUrl(path)
      await supabase.from('order_images').insert({ order_id: orderId, stage, url: data.publicUrl, uploaded_by: actorId })
      onChange()
    } else {
      alert('فشل رفع الصورة: ' + upErr.message)
    }
    setUploading(false)
  }

  return (
    <div className="card card-pad" style={{ marginTop: 16 }}>
      <div className="section-title" style={{ marginTop: 0 }}>رفع الصور</div>
      <div className="form-grid cols-3">
        <div className="field"><label>صورة المعاينة (عند زيارة المكان)</label><input type="file" accept="image/*" onChange={e => upload(e, 'before')} disabled={uploading} /></div>
        <div className="field"><label>أثناء التنفيذ</label><input type="file" accept="image/*" onChange={e => upload(e, 'during')} disabled={uploading} /></div>
        <div className="field"><label>بعد التنفيذ (مطلوبة للإغلاق)</label><input type="file" accept="image/*" onChange={e => upload(e, 'after')} disabled={uploading} /></div>
      </div>
      {uploading && <div className="muted" style={{ fontSize: 12.5 }}>جارِ الرفع...</div>}
    </div>
  )
}

function InspectionForm({ order, specialties, onDone }) {
  const orderId = order.id
  const { profile } = useAuth()
  const [specialtyId, setSpecialtyId] = useState('')
  const [workersRequired, setWorkersRequired] = useState(1)
  const [extraSpecialties, setExtraSpecialties] = useState([])
  const [extraInput, setExtraInput] = useState('')
  const [saving, setSaving] = useState(false)

  // جلب تخصصات المقاول
  const [mySpecialties, setMySpecialties] = useState([])
  useEffect(() => {
    if (profile?.contractor_id) {
      supabase.from('contractor_specialties').select('specialty_id, specialties(name)').eq('contractor_id', profile.contractor_id)
        .then(({ data }) => setMySpecialties((data || []).map(cs => ({ id: cs.specialty_id, name: cs.specialties?.name }))))
    }
  }, [profile?.contractor_id])

  function addExtraSpecialty() {
    if (!extraInput.trim()) return
    if (!extraSpecialties.includes(extraInput.trim())) {
      setExtraSpecialties([...extraSpecialties, extraInput.trim()])
    }
    setExtraInput('')
  }

  async function submitInspection() {
    if (!specialtyId) return alert('يجب اختيار التخصص الأساسي')
    setSaving(true)
    const specialty = specialties.find(s => s.id === specialtyId)
    const durationMinutes = (order.priority === '1'
      ? specialty?.default_duration_urgent_minutes
      : specialty?.default_duration_normal_minutes) || 480
    const startTime = new Date()
    const deadline = new Date(startTime.getTime() + durationMinutes * 60000)

    const update = {
      specialty_id: specialtyId,
      workers_required: workersRequired,
      status: 'awaiting_workers',
    }
    // لو المشرف محدد موعد نهائي من الأول، منغيرهوش
    if (!order.deadline_time) {
      update.start_time = startTime.toISOString()
      update.deadline_time = deadline.toISOString()
      update.planned_duration_minutes = durationMinutes
    }
    await supabase.from('orders').update(update).eq('id', orderId)

    logAction(profile.id, 'inspection_completed', {
      specialty_id: specialtyId,
      workers_required: workersRequired,
      extra_specialties: extraSpecialties.length > 0 ? extraSpecialties : undefined,
    }, orderId)

    // إشعار + واتساب للأدمن إن المقاول خلص المعاينة
    // (عبر دالة list_admin_phones لأن RLS يمنع المقاول من قراءة بروفايلات الأدمن)
    const { data: admins } = await supabase.rpc('list_admin_phones')
    const { data: orderInfo } = await supabase.from('orders').select('order_number, unit_number').eq('id', orderId).single()
    const specialtyName = specialties.find(s => s.id === specialtyId)?.name
    for (const admin of (admins || [])) {
      sendNotification(admin.admin_id, `🔍 المقاول أنهى معاينة طلب #${orderInfo?.order_number} (${orderInfo?.unit_number}) — التخصص: ${specialtyName}`, orderId, 'inspection_done', admin.admin_phone || null)
    }

    setSaving(false)
    onDone()
  }

  return (
    <div className="card card-pad" style={{ marginTop: 16, border: '2px solid var(--amber)' }}>
      <div className="section-title" style={{ marginTop: 0 }}>🔍 المعاينة الميدانية</div>
      <div className="alert alert-amber" style={{ marginBottom: 12, fontSize: 13 }}>
        لم يتم تحديد التخصص بعد. يرجى تحديد التخصص الأساسي وعدد العمال المطلوبين بعد المعاينة.
      </div>
      <div className="form-grid">
        <div className="field">
          <label>التخصص الأساسي</label>
          <select value={specialtyId} onChange={e => setSpecialtyId(e.target.value)} required>
            <option value="">اختر التخصص...</option>
            {(mySpecialties.length ? mySpecialties : specialties).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
        <div className="field">
          <label>عدد العمال المطلوب</label>
          <input type="number" min={1} max={20} value={workersRequired} onChange={e => setWorkersRequired(+e.target.value)} />
        </div>
      </div>
      <div style={{ marginTop: 8 }}>
        <label style={{ fontWeight: 600, fontSize: 13 }}>إضافة تخصصات أخرى (اختياري)</label>
        <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
          <input placeholder="اسم التخصص الإضافي" value={extraInput} onChange={e => setExtraInput(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), addExtraSpecialty())} />
          <button type="button" className="btn btn-ghost btn-sm" onClick={addExtraSpecialty}>+ إضافة</button>
        </div>
        {extraSpecialties.length > 0 && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
            {extraSpecialties.map((s, i) => (
              <span key={i} className="badge" style={{ background: 'var(--amber-soft)', color: 'var(--amber)' }}>
                {s}
                <button onClick={() => setExtraSpecialties(extraSpecialties.filter((_, j) => j !== i))}
                  style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'inherit', fontWeight: 800, padding: 0, marginInlineStart: 4 }}>×</button>
              </span>
            ))}
          </div>
        )}
      </div>
      <button className="btn btn-primary" style={{ marginTop: 14 }} disabled={!specialtyId || saving} onClick={submitInspection}>
        {saving ? 'جارِ الحفظ...' : '✅ تأكيد المعاينة وبدء التنفيذ'}
      </button>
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

function ContractorPrices({ orderId, order, onChange }) {
  const [partsCost, setPartsCost] = useState(order?.parts_cost || 0)
  const [materialsCost, setMaterialsCost] = useState(order?.materials_cost || 0)
  const [laborCost, setLaborCost] = useState(order?.labor_cost || 0)
  const [saving, setSaving] = useState(false)

  async function savePrices() {
    setSaving(true)
    await supabase.from('orders').update({
      parts_cost: partsCost || 0,
      materials_cost: materialsCost || 0,
      labor_cost: laborCost || 0,
    }).eq('id', orderId)
    setSaving(false)
    onChange()
  }

  const total = Number(partsCost || 0) + Number(materialsCost || 0) + Number(laborCost || 0)

  return (
    <div className="card card-pad" style={{ marginTop: 16, border: '2px solid var(--brand)' }}>
      <div className="section-title" style={{ marginTop: 0 }}>💰 التكاليف</div>
      <div className="form-grid cols-3">
        <div className="field">
          <label>قطع الغيار (ج.م)</label>
          <input type="number" min={0} step={0.01} value={partsCost} onChange={e => setPartsCost(+e.target.value)} />
        </div>
        <div className="field">
          <label>الخامات (ج.م)</label>
          <input type="number" min={0} step={0.01} value={materialsCost} onChange={e => setMaterialsCost(+e.target.value)} />
        </div>
        <div className="field">
          <label>المصنعية (ج.م)</label>
          <input type="number" min={0} step={0.01} value={laborCost} onChange={e => setLaborCost(+e.target.value)} />
        </div>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
        <div style={{ fontSize: 14, fontWeight: 700 }}>الإجمالي: <span style={{ color: 'var(--brand)' }}>{total.toLocaleString('ar-EG')} ج.م</span></div>
        <button className="btn btn-primary btn-sm" onClick={savePrices} disabled={saving}>{saving ? 'جارِ الحفظ...' : '💾 حفظ الأسعار'}</button>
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
    status: order.status || 'new',
    workers_required: order.workers_required || 1,
    specialty_id: order.specialty_id || '',
    deadline_time: order.deadline_time ? toLocalInput(order.deadline_time) : '',
  })
  const initialDeadline = order.deadline_time ? toLocalInput(order.deadline_time) : ''
  const [saving, setSaving] = useState(false)

  const STATUS_OPTIONS = [
    { value: 'new', label: 'جديد' },
    { value: 'assigned', label: 'مُسند' },
    { value: 'scheduled', label: 'مجدول' },
    { value: 'awaiting_workers', label: 'في انتظار العمال' },
    { value: 'in_progress', label: 'قيد التنفيذ' },
    { value: 'stopped', label: 'متوقف' },
    { value: 'completed', label: 'منجز' },
    { value: 'overdue', label: 'متأخر' },
  ]

  async function handleSave() {
    setSaving(true)
    const update = {
      unit_number: form.unit_number,
      customer_name: form.customer_name,
      customer_phone: form.customer_phone || null,
      problem_description: form.problem_description,
      priority: form.priority,
      status: form.status,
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
        <div className="field"><label>الحالة</label>
          <select value={form.status} onChange={e => setForm({...form, status: e.target.value})}>
            {STATUS_OPTIONS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </div>
        <div className="field"><label>عدد العمال المطلوب</label>
          <input type="number" min={1} max={20} value={form.workers_required} onChange={e => setForm({...form, workers_required: +e.target.value})} />
        </div>
      </div>
      <div className="field"><label>التخصص</label>
        <select value={form.specialty_id} onChange={e => setForm({...form, specialty_id: e.target.value})}>
          <option value="">— لم يُحدد (يحدده المقاول في المعاينة)</option>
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
        هل أنت متأكد من حذف طلب <b>#{order.order_number}</b> ({order.unit_number})؟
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

function WorkersRequiredEditor({ order, onUpdate }) {
  const [value, setValue] = useState(order.workers_required || 1)
  const [saving, setSaving] = useState(false)

  async function save() {
    setSaving(true)
    await onUpdate(value)
    setSaving(false)
  }

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 0' }}>
      <label style={{ fontWeight: 600, fontSize: 13 }}>عدد العمال المطلوب:</label>
      <input type="number" min={1} max={20} value={value} onChange={e => setValue(+e.target.value)} style={{ width: 70 }} />
      <button className="btn btn-ghost btn-sm" onClick={save} disabled={saving || value === order.workers_required}>
        {saving ? '...' : 'حفظ'}
      </button>
    </div>
  )
}

function CloseForm({ hasAfterImage, onClose, order }) {
  const [notes, setNotes] = useState('')
  const [result, setResult] = useState('fully_resolved')
  const [finalPrice, setFinalPrice] = useState(order?.final_price || '')
  const needsNotes = result !== 'fully_resolved'

  const contractorTotal = Number(order?.parts_cost || 0) + Number(order?.materials_cost || 0) + Number(order?.labor_cost || 0)

  return (
    <div className="card card-pad" style={{ marginTop: 16 }}>
      <div className="section-title" style={{ marginTop: 0 }}>إغلاق الطلب</div>
      {!hasAfterImage && <div className="alert alert-amber">يجب رفع صورة بعد التنفيذ قبل إغلاق الطلب.</div>}

      {/* ملخص الأسعار */}
      {(order?.parts_cost || order?.materials_cost || order?.labor_cost) ? (
        <div style={{ background: 'var(--bg)', borderRadius: 8, padding: 12, marginBottom: 12, fontSize: 13.5 }}>
          <div style={{ fontWeight: 600, marginBottom: 6 }}>💰 ملخص التكاليف (أدخلها المقاول):</div>
          <div>قطع الغيار: <b>{Number(order.parts_cost || 0).toLocaleString('ar-EG')} ج.م</b></div>
          <div>الخامات: <b>{Number(order.materials_cost || 0).toLocaleString('ar-EG')} ج.م</b></div>
          <div>المصنعية: <b>{Number(order.labor_cost || 0).toLocaleString('ar-EG')} ج.م</b></div>
          <div style={{ borderTop: '1px solid var(--line)', paddingTop: 6, marginTop: 6, fontWeight: 700 }}>إجمالي المقاول: <span style={{ color: 'var(--brand)' }}>{contractorTotal.toLocaleString('ar-EG')} ج.م</span></div>
        </div>
      ) : (
        <div className="muted" style={{ fontSize: 12.5, marginBottom: 10 }}>لم يُدخل المقاول أسعاراً بعد</div>
      )}

      {/* السعر النهائي — الأدمن بيحدده */}
      <div className="field">
        <label>💰 السعر النهائي للطلب (ج.م) <span style={{ color: 'var(--bad)' }}>*</span></label>
        <input type="number" min={0} step={0.01} value={finalPrice} onChange={e => setFinalPrice(+e.target.value)}
          placeholder={contractorTotal > 0 ? `إجمالي المقاول: ${contractorTotal}` : 'أدخل السعر النهائي'} required />
        {contractorTotal > 0 && !finalPrice && (
          <button type="button" className="btn btn-ghost btn-sm" style={{ marginTop: 4 }}
            onClick={() => setFinalPrice(contractorTotal)}>استخدام إجمالي المقاول ({contractorTotal.toLocaleString('ar-EG')} ج.م)</button>
        )}
      </div>

      <div className="field"><label>نتيجة الخدمة</label>
        <select value={result} onChange={e => setResult(e.target.value)}>
          <option value="fully_resolved">تم الحل بالكامل</option>
          <option value="partially_resolved">تم الحل جزئياً</option>
          <option value="needs_revisit">يحتاج زيارة أخرى</option>
        </select>
      </div>
      <div className="field">
        <label>ملاحظات {needsNotes && <span style={{ color: 'var(--bad)' }}>(مطلوب)</span>}</label>
        <textarea rows={3} value={notes} onChange={e => setNotes(e.target.value)} placeholder={needsNotes ? "اكتب سبب عدم إتمام الحل بالكامل..." : "ملاحظات إضافية (اختياري)..."} />
      </div>
      <button className="btn btn-primary" disabled={!hasAfterImage || (needsNotes && !notes.trim()) || !finalPrice} onClick={() => onClose({ execution_notes: notes, repair_result: result, final_price: finalPrice })}>إنهاء وإغلاق الطلب</button>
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
