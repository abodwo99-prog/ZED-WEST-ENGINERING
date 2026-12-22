-- 31: إصلاح ملاحظات الاختبار (من 6 لـ 15)
-- شغّله لوحده في SQL Editor بتاع مشروع Building بعد 30. آمن لو اتشغّل أكتر من مرة.

-- (1) تاريخ انتهاء الضمان لحالات DLP و PQA
alter table fm_cases add column if not exists warranty_end date;
create index if not exists idx_fm_cases_warranty on fm_cases(warranty_end) where warranty_end is not null;

-- (2) خطة بكرة: "متأخرة" = اللي ميعادها قبل النهارده بس (من غير مهام النهارده)، ومهام النهارده بتتعرض لوحدها
create or replace function tomorrow_plan() returns jsonb as $$
  select jsonb_build_object(
    'date', cairo_today() + 1,
    'ppm', coalesce((select jsonb_agg(jsonb_build_object('building', building, 'n', n, 'today', today_n, 'late', late_n) order by building) from (
        select building,
               count(*) filter (where due_date = cairo_today() + 1 and status = 'pending') n,
               count(*) filter (where due_date = cairo_today() and status = 'pending') today_n,
               count(*) filter (where due_date < cairo_today() and status = 'pending') late_n
        from ppm_tasks group by building having count(*) filter (where due_date <= cairo_today() + 1 and status = 'pending') > 0) q), '[]'::jsonb),
    'cm', coalesce((select jsonb_agg(to_jsonb(c) order by c.due_at) from (
        select id, priority, building, location, problem, due_at from cm_requests
        where status <> 'closed' and due_at is not null and due_at < (cairo_today() + 2)::timestamp at time zone 'Africa/Cairo'
        order by due_at limit 30) c), '[]'::jsonb),
    'cases', coalesce((select jsonb_agg(to_jsonb(c) order by c.next_date nulls last, c.last_movement_at) from (
        select id, kind, case_no, building, unit, description, status, next_action, awaiting, next_date, last_movement_at
        from fm_cases
        where status not in ('done','verified','closed')
          and ((next_date is not null and next_date <= cairo_today() + 1) or last_movement_at < now() - interval '7 days')
        order by next_date nulls last, last_movement_at limit 40) c), '[]'::jsonb),
    'verify', coalesce((select jsonb_agg(to_jsonb(c) order by c.done_at) from (
        select id, kind, case_no, building, description, done_at from fm_cases where status = 'done' order by done_at limit 30) c), '[]'::jsonb),
    'pay', coalesce((select jsonb_agg(to_jsonb(p) order by p.stage_since) from (
        select ref_no, description, party, stage, stage_since from pay_requests
        where stage <> 'paid' and stage_since + (case stage when 'not_submitted' then 4 when 'pr' then 10 when 'po_draft' then 5
          when 'po_confirmed' then 7 when 'invoiced' then 4 else 14 end || ' days')::interval < (cairo_today() + 2)::timestamp at time zone 'Africa/Cairo'
        order by stage_since limit 30) p), '[]'::jsonb)
  );
$$ language sql stable security invoker set search_path = public;

-- (3) البحث العام: يلاقي الحالة بكودها (SR-4 / LK-2 / DLP-1 / PQA-3)
create or replace function global_search(p_q text) returns jsonb as $$
  with q as (select '%' || btrim(p_q) || '%' as l, btrim(p_q) as raw)
  select coalesce(jsonb_agg(x), '[]'::jsonb) from (
    select * from (
      select jsonb_build_object('src', 'CM', 'label', coalesce(building, '') || ' — ' || coalesce(location, '') || ' — ' || coalesce(problem, ''), 'sub', status, 'to', '/maintenance') x
        from cm_requests, q where building ilike q.l or location ilike q.l or problem ilike q.l or requester ilike q.l limit 8
    ) a union all select * from (
      select jsonb_build_object('src', 'حالة', 'label', (case kind when 'leak' then 'LK' else upper(kind) end) || '-' || case_no || ' — ' || coalesce(building, '') || ' ' || coalesce(unit, '') || ' — ' || left(description, 60), 'sub', status,
        'to', case kind when 'leak' then '/leakages' when 'sr' then '/service-requests' else '/dlp-pqa' end)
        from fm_cases, q where description ilike q.l or unit ilike q.l or building ilike q.l or case_no::text = q.raw
          or (case kind when 'leak' then 'LK' else upper(kind) end || '-' || case_no) ilike q.l
          or (upper(kind) || '-' || case_no) ilike q.l limit 10
    ) b union all select * from (
      select jsonb_build_object('src', 'أمر مقاول', 'label', '#' || wo_no || ' — ' || building || ' — ' || left(scope, 60), 'sub', status, 'to', '/snaglist')
        from work_orders, q where scope ilike q.l or location ilike q.l or building ilike q.l or wo_no::text = q.raw limit 8
    ) c union all select * from (
      select jsonb_build_object('src', 'دفع', 'label', '#' || ref_no || ' — ' || left(description, 60) || coalesce(' — ' || party, ''), 'sub', stage, 'to', '/payments')
        from pay_requests, q where description ilike q.l or party ilike q.l or pr_number ilike q.l or po_number ilike q.l or invoice_number ilike q.l or ref_no::text = q.raw limit 8
    ) d union all select * from (
      select jsonb_build_object('src', 'عرض سعر', 'label', '#' || q_no || ' — ' || left(description, 60) || coalesce(' — ' || unit, ''), 'sub', stage, 'to', '/payments')
        from quotations, q where description ilike q.l or unit ilike q.l or building ilike q.l or pr_number ilike q.l or confirmed_po_number ilike q.l or q_no::text = q.raw limit 8
    ) e union all select * from (
      select jsonb_build_object('src', 'تراكر', 'label', '#' || t_no || ' — ' || title || coalesce(' — ' || unit, ''), 'sub', status, 'to', '/payments')
        from tracker_items, q where title ilike q.l or description ilike q.l or unit ilike q.l or po_number ilike q.l or t_no::text = q.raw limit 8
    ) f union all select * from (
      select jsonb_build_object('src', 'مخزون', 'label', name || ' — رصيد ' || qty, 'sub', category, 'to', '/inventory')
        from inv_items, q where name ilike q.l or category ilike q.l or supplier ilike q.l limit 6
    ) g union all select * from (
      select jsonb_build_object('src', 'مقاول', 'label', name || coalesce(' — ' || trade, ''), 'sub', '', 'to', '/contractors')
        from contractors, q where name ilike q.l or trade ilike q.l limit 5
    ) h union all select * from (
      select jsonb_build_object('src', 'مهمة', 'label', title, 'sub', status, 'to', '/command')
        from todos, q where title ilike q.l or note ilike q.l limit 5
    ) i
  ) z where length(btrim(coalesce(p_q, ''))) >= 2;
$$ language sql stable security invoker set search_path = public;
alter function global_search(text) security invoker;
revoke execute on function global_search(text) from anon, public;
grant execute on function global_search(text) to authenticated;
