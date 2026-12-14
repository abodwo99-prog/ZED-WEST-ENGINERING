-- ========================================================================
-- تحديث (16): المهلة بأيام العمل — شيفت من 9 الصبح لـ 5 العصر
--
-- شغّله بعد ملف 15. طريقة التشغيل: Supabase > SQL Editor > New query > الصق الملف كله > Run
-- آمن للإعادة.
--
--   أولوية 1 = 24 ساعة = يوم عمل واحد
--   أولوية 2 = 72 ساعة = 3 أيام عمل
--   أولوية 3 = 120 ساعة = 5 أيام عمل
--   يوم العمل = شيفت 8 ساعات من 9:00 لـ 17:00 بتوقيت القاهرة
--   الجمعة والسبت إجازة أسبوعية دايماً، والإجازات الرسمية مابتتحسبش
-- ========================================================================

-- عدد ساعات العمل لكل أولوية = عدد الأيام × ساعات الشيفت
create or replace function priority_hours(p priority_level) returns numeric as $$
  select (case p::text when '1' then 1 when '2' then 3 when '3' then 5 else 3 end)
         * coalesce((select shift_hours from work_calendar where id = 1), 8)::numeric;
$$ language sql stable security definer set search_path = public;

alter table work_calendar alter column shift_start set default '09:00';
alter table work_calendar alter column weekend_days set default '{5,6}';

-- الجمعة (5) والسبت (6) إجازة أسبوعية دايماً، ولو الشيفت لسه على الافتراضي القديم (8 ص) نخليه 9 ص.
-- تعديل الصف ده بيعيد حساب مواعيد الطلبات المفتوحة تلقائي.
update work_calendar
set shift_start = case when shift_start = '08:00' then '09:00'::time else shift_start end,
    weekend_days = (select array_agg(distinct d order by d) from unnest(weekend_days || '{5,6}'::int[]) d),
    updated_at = now()
where id = 1;

-- إعادة حساب المهلة لكل الطلبات (المفتوحة: الموعد النهائي كمان، إلا لو المشرف مددها يدوي)
select recalc_open_orders_sla();
update orders set sla_due_at = add_work_hours(created_at, priority_hours(priority))
where status = 'completed';

notify pgrst, 'reload schema';
