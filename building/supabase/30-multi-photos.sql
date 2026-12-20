-- 30: أكتر من صورة للطلبات (طلبات الخدمة / التسريبات / DLP و PQA / الصيانة التصحيحية)
-- شغّله لوحده في SQL Editor بتاع مشروع Building. آمن لو اتشغّل أكتر من مرة.
alter table fm_cases add column if not exists photos text[] not null default '{}';
alter table cm_requests add column if not exists photos text[] not null default '{}';
