-- 32: إصلاح ملاحظات الاختبار (3 و2)
-- شغّله لوحده في SQL Editor بتاع مشروع المباني. آمن لو اتشغل أكتر من مرة.

-- 1) Work Pipeline كان بيقول "permission denied for function _staff_gate"
grant execute on function _staff_gate() to authenticated;

-- 2) لوحة الأولويات: تضم الصيانة الدورية المتأخرة (لكل مبنى) بدل ما تقول "مفيش متأخر"
create or replace function priority_board() returns jsonb as $$
  select coalesce(jsonb_agg(to_jsonb(z) order by z.score desc), '[]'::jsonb) from (
    select * from (
      select 'CM' as src, coalesce(building, '') || ' — ' || left(problem, 60) as label,
        round(50 + least(100, extract(epoch from now() - due_at) / 3600 / 6)
          + case priority when 'emergency' then 40 when 'p1' then 25 when 'p2' then 10 else 0 end)::int as score,
        'متأخر ' || floor(extract(epoch from now() - due_at) / 3600)::int || ' ساعة' as why, '/maintenance' as "to"
      from cm_requests where status <> 'closed' and due_at is not null and due_at < now()
      union all
      select 'حالة', upper(kind) || '-' || case_no || ' — ' || left(description, 60),
        round(20 + least(60, extract(epoch from now() - last_movement_at) / 86400 * 2) + case when kind = 'sr' then 15 else 0 end)::int,
        'من ' || floor(extract(epoch from now() - last_movement_at) / 86400)::int || ' يوم من غير حركة',
        case kind when 'leak' then '/leakages' when 'sr' then '/service-requests' else '/dlp-pqa' end
      from fm_cases where status not in ('done','verified','closed') and last_movement_at < now() - interval '3 days'
      union all
      select 'دفع', '#' || ref_no || ' — ' || left(description, 60),
        round(30 + least(60, extract(epoch from now() - stage_since) / 86400 * 2))::int,
        'واقف في ' || stage || ' من ' || floor(extract(epoch from now() - stage_since) / 86400)::int || ' يوم', '/payments'
      from pay_requests where stage <> 'paid' and stage_since + (case stage when 'not_submitted' then 4 when 'pr' then 10 when 'po_draft' then 5
        when 'po_confirmed' then 7 when 'invoiced' then 4 else 14 end || ' days')::interval < now()
      union all
      select 'أمر مقاول', '#' || w.wo_no || ' — ' || w.building || ' — ' || left(w.scope, 50), 25, 'مفيش متابعة النهارده', '/snaglist'
      from work_orders w where w.status <> 'closed' and not exists (select 1 from work_order_updates u where u.wo_id = w.id and u.update_date = cairo_today())
      union all
      select 'عرض سعر', '#' || q_no || ' — ' || left(description, 60), round(20 + least(40, extract(epoch from now() - stage_since) / 86400))::int,
        'واقف في ' || stage || ' من ' || floor(extract(epoch from now() - stage_since) / 86400)::int || ' يوم', '/payments'
      from quotations where stage not in ('paid','cancelled') and stage_since < now() - interval '7 days'
      union all
      select 'صيانة دورية', 'مبنى ' || p.building || ' — ' || p.cnt || ' مهمة دورية متأخرة',
        round(40 + least(60, (cairo_today() - p.oldest) * 2))::int,
        'أقدم ميعاد من ' || (cairo_today() - p.oldest) || ' يوم', '/maintenance'
      from (select building, count(*) cnt, min(due_date) oldest from ppm_tasks where status = 'pending' and due_date < cairo_today() group by building) p
    ) u order by score desc limit 25
  ) z;
$$ language sql stable security invoker set search_path = public;
grant execute on function priority_board() to authenticated;

-- 3) بيانات العميل في طلب الخدمة / التسريب
alter table fm_cases add column if not exists customer_name text;
alter table fm_cases add column if not exists customer_phone text;
