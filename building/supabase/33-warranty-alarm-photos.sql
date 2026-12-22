-- 33: تنبيه انتهاء الضمان + إضافة صور لطلب موجود
-- شغّله لوحده في SQL Editor بتاع مشروع المباني (بعد 29-32). آمن لو اتشغل أكتر من مرة.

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
  -- الحالات: SR مهلتها 48 ساعة من آخر حركة، والباقي 7 أيام. وتاريخ «الإجراء الجاي» لو عدّى. وحالة «تمت» محتاجة تحقق.
  return query
  select case when k.kind in ('pqa', 'dlp') then 'dlp' else k.kind end, k.id::text,
    case when k.status = 'done' then 'soon'
         when (k.next_date is not null and k.next_date < today)
           or (k.kind = 'sr' and k.last_movement_at < now() - interval '48 hours')
           or (k.kind <> 'sr' and k.last_movement_at < now() - interval '7 days') then 'overdue'
         else 'soon' end,
    case k.kind when 'leak' then 'تسريب' when 'sr' then 'SR' when 'pqa' then 'PQA' else 'DLP' end || '-' || k.case_no || ' — ' || left(k.description, 60),
    case when k.status = 'done' then 'تمت — محتاجة تحقق'
         when k.next_date is not null and k.next_date < today then 'تاريخ الإجراء الجاي عدّى: ' || k.next_date::text
         else 'من ' || greatest(1, extract(day from now() - k.last_movement_at)::int) || ' يوم من غير حركة' end,
    k.building, k.last_movement_at, k.priority
  from fm_cases k
  where k.status not in ('verified', 'closed')
    and (k.status = 'done'
         or (k.next_date is not null and k.next_date < today)
         or (k.kind = 'sr' and k.last_movement_at < now() - interval '36 hours')
         or (k.kind <> 'sr' and k.last_movement_at < now() - interval '5 days'));

  -- انتهاء الضمان (DLP / PQA): قبل الانتهاء بـ30 يوم أو بعده
  return query
  select 'dlp', 'warranty-' || k.id::text,
    case when k.warranty_end < today then 'overdue' else 'soon' end,
    case k.kind when 'pqa' then 'PQA' else 'DLP' end || '-' || k.case_no || ' — ' || left(k.description, 50),
    case when k.warranty_end < today then 'الضمان انتهى من ' || (today - k.warranty_end) || ' يوم'
         when k.warranty_end = today then 'الضمان بينتهي النهارده'
         else 'الضمان بينتهي بعد ' || (k.warranty_end - today) || ' يوم' end,
    k.building, k.warranty_end::timestamptz, null::text
  from fm_cases k
  where k.kind in ('dlp', 'pqa') and k.warranty_end is not null and k.status not in ('verified', 'closed')
    and k.warranty_end <= today + 30;

  -- الدفع: كل مرحلة ليها مهلة (لم يُقدَّم 4 أيام / PR 10 / PO مسودة 5 / PO مؤكد 7 / فاتورة 4 / مُقدَّم 14)
  return query
  select 'pay', p.id::text,
    case when p.stage_since < now() - make_interval(days => d.days) then 'overdue' else 'soon' end,
    'دفع #' || p.ref_no || ' — ' || left(p.description, 50),
    'في المرحلة من ' || greatest(0, extract(day from now() - p.stage_since)::int) || ' يوم (المهلة ' || d.days || ' يوم)',
    null::text, p.stage_since + make_interval(days => d.days), null::text
  from pay_requests p
  join (values ('not_submitted', 4), ('pr', 10), ('po_draft', 5), ('po_confirmed', 7), ('invoiced', 4), ('submitted', 14)) d(stage, days) on d.stage = p.stage
  where p.stage_since < now() - make_interval(days => (d.days * 0.75)::int);
end;
$$ language plpgsql stable security invoker set search_path = public;

revoke execute on function alarms() from anon, public;
grant execute on function alarms() to authenticated;

-- إضافة صور لحالة (SR / تسريب / DLP / PQA) موجودة
create or replace function fm_case_add_photos(p_id uuid, p_photos text[]) returns void as $$
begin
  if not ppm_can_work() then raise exception 'غير مصرح'; end if;
  update fm_cases set photos = coalesce(photos, '{}') || coalesce(p_photos, '{}'), last_movement_at = now() where id = p_id;
end;
$$ language plpgsql security definer set search_path = public;
revoke execute on function fm_case_add_photos(uuid, text[]) from anon, public;
grant execute on function fm_case_add_photos(uuid, text[]) to authenticated;

-- إضافة صور لطلب صيانة تصحيحية (CM) موجود
create or replace function cm_add_photos(p_id uuid, p_photos text[]) returns void as $$
begin
  if not ppm_can_work() then raise exception 'غير مصرح'; end if;
  update cm_requests set photos = coalesce(photos, '{}') || coalesce(p_photos, '{}') where id = p_id;
end;
$$ language plpgsql security definer set search_path = public;
revoke execute on function cm_add_photos(uuid, text[]) from anon, public;
grant execute on function cm_add_photos(uuid, text[]) to authenticated;
