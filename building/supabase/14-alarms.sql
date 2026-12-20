-- Building: التنبيهات — تجمع المتأخر والقريب من كل الشاشات في قايمة واحدة
-- شغّل الملف كله مرة واحدة (بعد 12 و13). آمن لو اتشغل أكتر من مرة.
-- state: critical (حرج) / overdue (متأخر) / soon (قرّب) — الحسابات بتتم بتوقيت القاهرة.

create or replace function alarms() returns table (
  source text, ref_id text, state text, title text, detail text, building text, due timestamptz, priority text
) as $$
#variable_conflict use_column
declare today date := cairo_today();
begin
  if not ppm_is_active() then raise exception 'غير مصرح'; end if;

  -- الصيانة التصحيحية: عدّى الـ SLA أو قرّب (آخر 25% من المدة، أو يوم لو طويل المدى)
  return query
  select 'cm', c.id::text,
    case when c.due_at < now() and c.priority in ('emergency', 'p1') then 'critical'
         when c.due_at < now() then 'overdue' else 'soon' end,
    c.problem, c.phase || ' — ' || c.location, c.building, c.due_at, c.priority
  from cm_requests c
  where c.status <> 'closed' and c.due_at is not null
    and (c.due_at < now()
         or c.due_at < now() + case when c.priority = 'long' then interval '3 days'
                                    else make_interval(secs => c.sla_hours * 3600 * 0.25) end);

  -- الصيانة الدورية: متأخرة لكل مبنى، وبتستحق النهارده لكل مبنى
  return query
  select 'ppm', 'late-' || t.building, 'overdue',
    t.cnt || ' مهمة دورية متأخرة', 'أقدم ميعاد: ' || t.oldest::text, t.building, t.oldest::timestamptz, null::text
  from (select building, count(*) cnt, min(due_date) oldest from ppm_tasks where status = 'pending' and due_date < today group by building) t;
  return query
  select 'ppm', 'today-' || t.building, 'soon',
    t.cnt || ' مهمة دورية النهارده', 'لسه ما اتنفذتش', t.building, today::timestamptz, null::text
  from (select building, count(*) cnt from ppm_tasks where status = 'pending' and due_date = today group by building) t;

  -- المخزون
  return query
  select 'inventory', i.id::text, case when i.qty <= 0 then 'overdue' else 'soon' end,
    i.name, case when i.qty <= 0 then 'نفد من المخزون' else 'رصيد ' || i.qty || ' ' || i.uom || ' (الحد الأدنى ' || i.min_qty || ')' end,
    i.store, null::timestamptz, null::text
  from inv_items i where i.active and (i.qty <= 0 or (i.min_qty > 0 and i.qty <= i.min_qty));

  -- أوامر شغل المقاولين: عدّى ميعاد الانتهاء / مفيش متابعة النهارده / المقاول ما حددش ميعاد
  return query
  select 'workorder', w.id::text,
    case when w.expected_end < today then 'overdue' else 'soon' end,
    'أمر شغل #' || w.wo_no || ' — ' || c.name,
    case when w.expected_end < today then 'عدّى ميعاد الانتهاء ' || w.expected_end::text
         when w.expected_end is null then 'المقاول ما حددش وقت الانتهاء'
         else 'مفيش متابعة النهارده' end,
    w.building, w.expected_end::timestamptz, null::text
  from work_orders w join contractors c on c.id = w.contractor_id
  where w.status <> 'closed'
    and (w.expected_end < today
         or (w.created_at::date < today and w.expected_end is null)
         or (w.created_at::date < today and not exists (select 1 from work_order_updates u where u.wo_id = w.id and u.update_date = today)));

  -- المرور اليومي: مباني ما اتمرّش عليها النهارده (تنبيه واحد مجمّع)
  return query
  select 'walk', 'walk-today', 'soon',
    (select count(*) from ppm_buildings b where not exists (select 1 from walk_rounds r where r.walk_date = today and r.building = b.code))::text
      || ' مبنى ما اتمرّش عليه النهارده',
    'من إجمالي ' || (select count(*) from ppm_buildings) || ' مبنى', null::text, null::timestamptz, null::text
  where exists (select 1 from ppm_buildings b where not exists (select 1 from walk_rounds r where r.walk_date = today and r.building = b.code));
end;
$$ language plpgsql stable security invoker set search_path = public;

revoke execute on function alarms() from anon, public;
grant execute on function alarms() to authenticated;
