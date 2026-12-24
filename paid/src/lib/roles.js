// الأدوار ومراحل الطلب — نفس القيم اللي في supabase/19-workflow.sql
// مؤقت: Provider Dispatcher بيقوم بدور Provider Admin كمان (لغياب الأدمن).
// للرجوع: خليها false (ومعاها ملف SQL الرجوع 35-revert-dispatcher-as-admin.sql)
export const DISPATCHER_ACTS_AS_ADMIN = true
export const rolesOf = role => (DISPATCHER_ACTS_AS_ADMIN && role === 'provider_dispatcher' ? ['provider_dispatcher', 'provider_admin'] : [role])
export const hasAnyRole = (role, list) => rolesOf(role).some(r => list.includes(r))

export const ROLES = ['admin', 'viewer', 'fm_dispatcher', 'fm_admin', 'provider_dispatcher', 'provider_admin', 'opm_site_eng', 'zone_owner']

export const ROLE_LABEL = {
  admin: 'مدير',
  viewer: 'مشاهد',
  fm_dispatcher: 'FM Dispatcher (OPM)',
  fm_admin: 'FM Admin (OPM)',
  provider_dispatcher: 'Provider Dispatcher',
  provider_admin: 'Provider Admin',
  provider_site_manager: 'Provider On-site Manager',
  opm_site_eng: 'OPM Site Supervisor',
  zone_owner: 'Zone Owner',
}

export const isProviderRole = role => String(role || '').startsWith('provider_')

export const STAGE_LABELS = {
  new: 'New Order',
  assigned: 'Assigned',
  working_diagnosis: 'Scheduled',
  working_client: 'Working — رد العميل',
  collecting_cost: 'Collecting Cost',
  compensation_approval: 'موافقة المدير (Compensation / بدون دفع)',
  ready: 'مدفوع — جاهز للتشغيل',
  execution: 'تحت التنفيذ',
  verifying: 'Works Verifying',
  leakage_approval: 'موافقة تحويل Leakage Compensations',
  cancel_approval: 'موافقة إلغاء',
  debt_approval: 'موقوف — مديونية',
  debt_collection: 'تحصيل مديونية',
  leakage: 'Leakage Compensations',
  closed: 'مقفول',
  cancelled: 'ملغي',
}

export const STAGE_OWNER = {
  new: 'fm_dispatcher',
  assigned: 'provider_dispatcher',
  working_diagnosis: 'provider_admin',
  working_client: 'provider_dispatcher',
  collecting_cost: 'fm_admin',
  compensation_approval: 'admin',
  ready: 'provider_admin',
  execution: 'provider_admin',
  leakage_approval: 'fm_dispatcher',
  cancel_approval: 'fm_dispatcher',
  debt_approval: 'admin',
  debt_collection: 'fm_admin',
  leakage: 'zone_owner',
  verifying: 'opm_site_eng',
}

export const PAYMENT_LABELS = {
  unpaid: 'لم يتم الدفع',
  not_required: 'مفيش دفع (Leakage Compensations)',
  paid: 'تم الدفع',
  unpaid_pending: 'لم يتم الدفع — في انتظار موافقة المدير على المتابعة',
  compensation_pending: 'Compensation — في انتظار موافقة المدير',
  compensation_approved: 'Compensation — معتمد',
}

export const CUSTOMER_TYPES = { owner: 'مالك الوحدة', tenant: 'مستأجر' }
