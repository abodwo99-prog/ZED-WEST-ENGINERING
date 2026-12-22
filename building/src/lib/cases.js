export const STATUS_LABEL = {
  not_started: 'لم يبدأ', in_progress: 'شغال', case_study: 'دراسة حالة', pending_customer: 'منتظر العميل',
  pending_approval: 'منتظر الموافقة', pending_cm: 'منتظر CM', approved_cm: 'موافقة CM', pending_sub: 'منتظر مقاول الباطن',
  needs_confirm: 'محتاج تأكيد', done: 'تمت', verified: 'تم التحقق', closed: 'مقفول',
}
export const CLOSED = ['done', 'verified', 'closed']
export const COST_CENTERS = ['مصروفات خدمات صلبة', 'مصروفات خدمات مدفوعة', 'منطقة مشتركة DLP', 'وحدة مخزون', 'وحدة تعويض']
export const SR_SOURCES = ['فحص CM', 'قسم تاني', 'عميل', 'حضور شخصي', 'كول سنتر', 'تليفون', 'تطبيق الموبايل']
export const SR_CATEGORIES = ['مدني', 'كهرباء', 'سباكة', 'نجارة', 'دهانات', 'نظافة', 'جمع مخلفات', 'سلامة', 'إنذار حريق', 'أخرى']
export const PRIORITY_LABEL = { high: 'عالية', medium: 'متوسطة', low: 'منخفضة', very_low: 'منخفضة جدا' }
export const NEXT_ACTIONS = ['متابعة العميل', 'متابعة CM', 'زيارة موقع', 'تنفيذ الشغل', 'طلب عرض سعر', 'طلب موافقة', 'تحقق من القفل', 'قفل مكرر', 'تصعيد']
export const AWAITING = ['دخول العميل', 'رد العميل', 'رد CM', 'خامات', 'عرض سعر', 'موافقة', 'ميعاد زيارة', 'مقاول', 'عمالة', 'تحقق']

// إعداد كل نوع: العنوان، الحالات المسموحة، والحقول المطلوبة
export const KINDS = {
  leak: { label: 'تسريب', prefix: 'LK', statuses: ['in_progress', 'case_study', 'pending_customer', 'pending_approval', 'pending_cm', 'approved_cm', 'pending_sub', 'needs_confirm', 'done'], fields: ['cost_center', 'incident_date', 'owner', 'customer'], unit: true, descLabel: 'وصف التسريب / ملاحظات' },
  sr: { label: 'طلب خدمة', prefix: 'SR', statuses: ['in_progress', 'pending_customer', 'pending_approval', 'pending_cm', 'needs_confirm', 'done', 'verified', 'closed'], fields: ['source', 'category', 'priority', 'owner', 'customer', 'chase'], unit: false, descLabel: 'وصف الطلب' },
  pqa: { label: 'PQA', prefix: 'PQA', statuses: ['not_started', 'in_progress', 'pending_customer', 'pending_approval', 'pending_cm', 'needs_confirm', 'done', 'verified', 'closed'], fields: ['owner', 'customer', 'chase', 'warranty'], unit: true, descLabel: 'ملاحظات' },
  dlp: { label: 'DLP', prefix: 'DLP', statuses: ['not_started', 'in_progress', 'pending_customer', 'pending_approval', 'pending_cm', 'needs_confirm', 'done', 'verified', 'closed'], fields: ['owner', 'customer', 'chase', 'warranty'], unit: true, descLabel: 'ملاحظات' },
}
