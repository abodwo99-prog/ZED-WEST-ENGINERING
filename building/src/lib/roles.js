// الأدوار: مدير / مهندس / فني / مشاهد / مقاول (المقاول بيشوف أوامر الشغل بتاعته بس)
export const ROLES = ['admin', 'fm_dispatcher', 'fm_admin', 'engineer', 'technician', 'viewer', 'contractor']
export const STAFF = ['admin', 'fm_dispatcher', 'fm_admin', 'engineer', 'technician', 'viewer']   // اللي يشوف شاشات القسم
export const WORKERS = ['admin', 'fm_dispatcher', 'fm_admin', 'engineer', 'technician']            // اللي يسجّل ويشتغل (مش مشاهد ولا مقاول)
export const ROLE_LABEL = { admin: 'مدير', engineer: 'مهندس', technician: 'فني', viewer: 'مشاهد', contractor: 'مقاول', fm_dispatcher: 'FM Dispatcher', fm_admin: 'FM Admin' }
export const DISPATCH = ['admin', 'fm_dispatcher', 'fm_admin']   // اللي يحدد مواعيد أوامر الشغل ويصدّر التقارير
export const CONTRACTOR_MANAGERS = ['admin', 'fm_admin']             // اللي يدير المقاولين
