-- Building: بحث موحد + ملف الوحدة + قرارات معلّقة + لوحة الأولويات + طباعة موحدة + جاهزية البيانات. للقراءة بس.
-- شغّله بعد 24-tracking.sql. آمن لو اتشغل أكتر من مرة.

create or replace function global_search(p_q text) returns jsonb as $$
  with q as (select '%' || btrim(p_q) || '%' as l, btrim(p_q) as raw)
  select coalesce(jsonb_agg(x), '[]'::jsonb) from (
    select * from (
      select jsonb_build_object('src', 'CM', 'label', coalesce(building, '') || ' — ' || coalesce(location, '') || ' — ' || coalesce(problem, ''), 'sub', status, 'to', '/maintenance') x
        from cm_requests, q where building ilike q.l or location ilike q.l or problem ilike q.l or requester ilike q.l limit 8
    ) a union all select * from (
      select jsonb_build_object('src', 'حالة', 'label', upper(kind) || '-' || case_no || ' — ' || coalesce(building, '') || ' ' || coalesce(unit, '') || ' — ' || left(description, 60), 'sub', status,
        'to', case kind when 'leak' then '/leakages' when 'sr' then '/service-requests' else '/dlp-pqa' end)
        from fm_cases, q where description ilike q.l or unit ilike q.l or building ilike q.l or case_no::text = q.raw limit 10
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

create or replace function unit_360(p_building text, p_unit text) returns jsonb as $$
  select jsonb_build_object(
    'cases', coalesce((select jsonb_agg(jsonb_build_object('ref', upper(kind) || '-' || case_no, 'desc', description, 'status', status, 'at', created_at) order by created_at desc)
        from fm_cases where (p_building is null or p_building = '' or building = p_building) and unit ilike '%' || p_unit || '%'), '[]'::jsonb),
    'cm', coalesce((select jsonb_agg(jsonb_build_object('place', location, 'desc', problem, 'status', status, 'at', created_at) order by created_at desc)
        from cm_requests where (p_building is null or p_building = '' or building = p_building) and location ilike '%' || p_unit || '%'), '[]'::jsonb),
    'quotes', coalesce((select jsonb_agg(jsonb_build_object('ref', '#' || q_no, 'desc', description, 'status', stage, 'amount', opm_price_after, 'at', created_at) order by created_at desc)
        from quotations where (p_building is null or p_building = '' or building = p_building) and unit ilike '%' || p_unit || '%'), '[]'::jsonb),
    'tracker', coalesce((select jsonb_agg(jsonb_build_object('ref', '#' || t_no, 'desc', title, 'status', status, 'amount', amount_after, 'at', created_at) order by created_at desc)
        from tracker_items where (p_building is null or p_building = '' or building = p_building) and unit ilike '%' || p_unit || '%'), '[]'::jsonb),
    'orders', coalesce((select jsonb_agg(jsonb_build_object('ref', '#' || wo_no, 'desc', scope, 'status', status, 'at', created_at) order by created_at desc)
        from work_orders where (p_building is null or p_building = '' or building = p_building) and location ilike '%' || p_unit || '%'), '[]'::jsonb)
  ) where length(btrim(coalesce(p_unit, ''))) >= 1;
$$ language sql stable security invoker set search_path = public;

create or replace function decision_queue() returns jsonb as $$
  select coalesce(jsonb_agg(x order by x->>'since'), '[]'::jsonb) from (
    select jsonb_build_object('type', 'حالة', 'ref', upper(kind) || '-' || case_no, 'label', coalesce(building, '') || ' — ' || left(description, 70),
      'why', case status when 'pending_approval' then 'منتظرة موافقة' when 'pending_cm' then 'منتظرة CM' when 'needs_confirm' then 'محتاجة تأكيد'
                         when 'case_study' then 'دراسة حالة' else 'تمت — محتاجة تحقق' end,
      'since', last_movement_at, 'to', case kind when 'leak' then '/leakages' when 'sr' then '/service-requests' else '/dlp-pqa' end) x
      from fm_cases where status in ('pending_approval','pending_cm','needs_confirm','case_study','done')
    union all
    select jsonb_build_object('type', 'عرض سعر', 'ref', '#' || q_no, 'label', left(description, 70), 'why', 'محتاج قرار / موافقة', 'since', stage_since, 'to', '/payments')
      from quotations where stage = 'quoted'
    union all
    select jsonb_build_object('type', 'دفع', 'ref', '#' || ref_no, 'label', left(description, 70), 'why', 'أمر شراء مسودة — محتاج تأكيد', 'since', stage_since, 'to', '/payments')
      from pay_requests where stage = 'po_draft'
    union all
    select jsonb_build_object('type', 'تراكر', 'ref', '#' || t_no, 'label', left(title, 70), 'why', 'منتظر', 'since', created_at, 'to', '/payments')
      from tracker_items where status = 'waiting'
  ) q;
$$ language sql stable security invoker set search_path = public;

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
    ) u order by score desc limit 25
  ) z;
$$ language sql stable security invoker set search_path = public;

create or replace function master_list() returns jsonb as $$
  select coalesce(jsonb_agg(to_jsonb(z) order by z.since), '[]'::jsonb) from (
    select 'CM' as type, '' as ref, building, location as unit, problem as descr, status, created_at as since, null::numeric as amount
      from cm_requests where status <> 'closed'
    union all select upper(kind), upper(kind) || '-' || case_no, building, unit, description, status, created_at, null
      from fm_cases where status not in ('done','verified','closed')
    union all select 'أمر مقاول', '#' || wo_no, building, location, scope, status, created_at, null from work_orders where status <> 'closed'
    union all select 'دفع', '#' || ref_no, null, null, description, stage, created_at, amount_after from pay_requests where stage <> 'paid'
    union all select 'عرض سعر', '#' || q_no, building, unit, description, stage, created_at, opm_price_after from quotations where stage not in ('paid','cancelled')
    union all select 'تراكر', '#' || t_no, building, unit, title, status, created_at, amount_after from tracker_items where status not in ('done','closed')
  ) z;
$$ language sql stable security invoker set search_path = public;

create or replace function readiness() returns jsonb as $$
begin
  if not ppm_is_active() then raise exception 'غير مصرح'; end if;
  return jsonb_build_object(
    'checks', jsonb_build_array(
      jsonb_build_object('label', 'شغلانات CM مفتوحة من غير مسؤول', 'n', (select count(*) from cm_requests where status <> 'closed' and responsible is null)),
      jsonb_build_object('label', 'شغلانات CM اتقفلت من غير صورة', 'n', (select count(*) from cm_requests where status = 'closed' and coalesce(close_photo_url, '') = '')),
      jsonb_build_object('label', 'حالات (تسريب / DLP / PQA) من غير مسؤول', 'n', (select count(*) from fm_cases where kind in ('leak','dlp','pqa') and owner is null and status not in ('done','verified','closed'))),
      jsonb_build_object('label', 'حالات من غير مبنى', 'n', (select count(*) from fm_cases where building is null)),
      jsonb_build_object('label', 'مدفوعات من غير رقم PR (بعد مرحلة PR)', 'n', (select count(*) from pay_requests where stage not in ('not_submitted','pr') and coalesce(pr_number, '') = '')),
      jsonb_build_object('label', 'عروض أسعار من غير مبلغ', 'n', (select count(*) from quotations where contractor_cost_before = 0 and stage not in ('request','cancelled'))),
      jsonb_build_object('label', 'مباني من غير مهام PPM', 'n', (select count(*) from ppm_buildings b where not exists (select 1 from ppm_tasks t where t.building = b.code))),
      jsonb_build_object('label', 'مباني من غير دوران الأسبوع ده', 'n', (select count(*) from ppm_buildings b where not exists (select 1 from rotation r where r.building = b.code and r.week_start = week_start(cairo_today())))),
      jsonb_build_object('label', 'مهندسين / فنيين من غير حضور مسجل النهارده', 'n', (select count(*) from profiles p where p.active and p.role in ('engineer','technician')
          and not exists (select 1 from attendance a where a.user_id = p.id and a.att_date = cairo_today()))),
      jsonb_build_object('label', 'أصناف مخزون من غير تكلفة', 'n', (select count(*) from inv_items where active and coalesce(unit_cost, 0) = 0))
    ),
    'manifest', jsonb_build_object(
      'مباني', (select count(*) from ppm_buildings), 'مهام PPM', (select count(*) from ppm_tasks), 'شغلانات CM', (select count(*) from cm_requests),
      'أوامر مقاولين', (select count(*) from work_orders), 'مقاولين', (select count(*) from contractors), 'حالات', (select count(*) from fm_cases),
      'مدفوعات', (select count(*) from pay_requests), 'عروض أسعار', (select count(*) from quotations), 'تراكر', (select count(*) from tracker_items),
      'مهام', (select count(*) from todos), 'أصناف مخزون', (select count(*) from inv_items), 'جولات مرور', (select count(*) from walk_rounds),
      'حسابات نشطة', (select count(*) from profiles where active))
  );
end;
$$ language plpgsql stable security definer set search_path = public;

revoke execute on function global_search(text), unit_360(text, text), decision_queue(), priority_board(), master_list(), readiness() from anon, public;
grant execute on function global_search(text), unit_360(text, text), decision_queue(), priority_board(), master_list(), readiness() to authenticated;
