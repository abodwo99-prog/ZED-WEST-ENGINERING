// نصوص أحداث الطلب (بتتعرض في سجل العمليات)
export const ACTION_LABELS = {
  cancel_request: 'طلب إلغاء بانتظار موافقة FM Dispatcher',
  cancel_approved: 'تمت الموافقة على الإلغاء',
  debt_approved: 'الأدمن وافق على طلب وحدة عليها مديونية',
  debt_rejected: 'الأدمن رفض طلب وحدة عليها مديونية',
  cancel_rejected: 'اترفض طلب الإلغاء',
  leakage_request: 'طلب تحويل لـ Leakage Compensations',
  leakage_approved: 'تمت الموافقة على التحويل لـ Leakage Compensations',
  leakage_rejected: 'تم رفض التحويل لـ Leakage Compensations',
  leakage_update: 'تحديث من Zone Owner',
  quotation_sent: 'تم إرسال عرض سعر للعميل',
  confirm_payment: 'تم تأكيد الدفع بعد المتابعة بدون دفع',
  send_to_provider: 'تم الإرسال للمقاول',
  confirm_inspection: 'تم تأكيد الطلب وتحديد ميعاد المعاينة',
  submit_diagnosis: 'تم التشخيص',
  report_delay: 'يوجد تأخير',
  work_done_in_inspection: 'الشغل اتعمل أثناء المعاينة',
  client_approved: 'العميل وافق',
  postpone: 'تأجيل',
  return_to_admin: 'رجع لـ Provider Admin',
  fm_edit: 'FM Admin عدّل بيانات الطلب',
  mark_unpaid: 'العميل اتبلغ بالتكلفة ولم يدفع — اتطلبت موافقة المدير للمتابعة بدون دفع',
  mark_paid: 'تم الدفع',
  request_compensation: 'طلب Compensation',
  approve_compensation: 'المدير وافق (Compensation / المتابعة بدون دفع)',
  reject_compensation: 'المدير رفض Compensation',
  send_to_site: 'تم الإرسال للموقع',
  daily_update: 'تحديث يومي',
  finish_work: 'خلص الشغل',
  verify_ok: 'OPM أكد المطابقة وتم الإغلاق',
  verify_reject: 'OPM رجّع الشغل بملاحظات',
  cancel: 'تم إلغاء الطلب',
}

export function describeAction(action, details) {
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
    order_updated: 'تم تعديل الطلب',
    deadline_extended: 'تم تمديد المهلة',
    quotation_sent: 'تم إرسال عرض سعر للعميل',
    inspection_dispatched: `العمالة خرجت للمعاينة${details?.workers ? ' — ' + details.workers : ''}`,
    upload_approved: 'تمت الموافقة على ملف مرفوع بالرابط',
    upload_rejected: 'تم رفض ملف مرفوع بالرابط',
    execution_followup: `متابعة يومية من Provider Dispatcher${details?.completed ? ' — الشغل استكمل' : details?.next_visit_at ? ' — الطلوع ' + new Date(details.next_visit_at).toLocaleString('ar-EG') : ''}${details?.note ? ' — ' + details.note : ''}`,
    stage_action: `${ACTION_LABELS[details?.action] || details?.action || ''}${details?.note ? ' — ' + details.note : ''}`,
  }
  return map[action] || action
}

// حدث واحد في السجل: النص + الملاحظة (لو فيه) منفصلين عشان الملاحظة تبان لوحدها
export function describeEvent(l) {
  const d = l.details || {}
  if (l.action === 'stage_action') return { text: ACTION_LABELS[d.action] || d.action || '', note: d.note || '' }
  return { text: describeAction(l.action, d), note: '' }
}
