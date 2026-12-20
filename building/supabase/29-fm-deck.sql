-- Building: بيانات تقرير FM الشهري (PowerPoint) — للقراءة بس. شغّله بعد 28-pay-access-csat.sql. آمن لو اتشغل أكتر من مرة.
-- متاح للمدير و FM Admin و FM Dispatcher بس (نفس صلاحية الدفع).

create or replace function _deck_month(p_s date) returns jsonb as $$
declare e date := (p_s + interval '1 month')::date; r jsonb;
begin
  select jsonb_build_object(
    'ppm', (select jsonb_build_object('total', count(*), 'done', count(*) filter (where status = 'done'),
        'not_done', count(*) filter (where status = 'not_done'), 'pending', count(*) filter (where status = 'pending'))
      from ppm_tasks where due_date >= p_s and due_date < e),
    'cm', (select jsonb_build_object('opened', count(*), 'closed', count(*) filter (where status = 'closed'),
        'still_open', count(*) filter (where status <> 'closed'),
        'sla_met', count(*) filter (where status = 'closed' and due_at is not null and closed_at <= due_at),
        'sla_total', count(*) filter (where status = 'closed' and due_at is not null),
        'late_open', count(*) filter (where status <> 'closed' and due_at is not null and due_at < now()))
      from cm_requests where created_at >= p_s and created_at < e),
    'sr', (select jsonb_build_object('received', count(*), 'resolved', count(*) filter (where status in ('done','verified','closed')))
      from fm_cases where kind = 'sr' and created_at >= p_s and created_at < e),
    'leak', (select jsonb_build_object('opened', count(*), 'closed', count(*) filter (where status in ('done','verified','closed')))
      from fm_cases where kind = 'leak' and created_at >= p_s and created_at < e),
    'csat', (select jsonb_build_object('responses', count(*), 'avg', round(avg(overall), 2),
        'satisfied_pct', case when count(*) = 0 then null else round(100.0 * count(*) filter (where overall >= 4) / count(*)) end)
      from csat where created_at >= p_s and created_at < e)
  ) into r;
  return r;
end;
$$ language plpgsql stable security definer set search_path = public;

create or replace function fm_monthly_deck(p_month date) returns jsonb as $$
declare s date := date_trunc('month', p_month)::date; e date := (date_trunc('month', p_month) + interval '1 month')::date; r jsonb;
begin
  perform _staff_gate();
  if not pay_access() then raise exception 'تقرير FM الشهري للمدير و FM Admin و FM Dispatcher فقط'; end if;
  select jsonb_build_object(
    'month', s,
    'cur', _deck_month(s), 'prev', _deck_month((s - interval '1 month')::date),
    'ppm_by_building', coalesce((select jsonb_agg(jsonb_build_object('k', building, 'total', t, 'done', d) order by building)
        from (select building, count(*) t, count(*) filter (where status = 'done') d from ppm_tasks where due_date >= s and due_date < e group by 1) x), '[]'::jsonb),
    'ppm_by_week', coalesce((select jsonb_agg(jsonb_build_object('k', 'W' || w, 'total', t, 'done', d) order by w)
        from (select ((extract(day from due_date)::int - 1) / 7 + 1) w, count(*) t, count(*) filter (where status = 'done') d
              from ppm_tasks where due_date >= s and due_date < e group by 1) x), '[]'::jsonb),
    'cm_by_priority', coalesce((select jsonb_agg(jsonb_build_object('k', coalesce(priority, '—'), 'opened', n, 'closed', c) order by priority)
        from (select priority, count(*) n, count(*) filter (where status = 'closed') c from cm_requests where created_at >= s and created_at < e group by 1) x), '[]'::jsonb),
    'cm_solved_by', (select jsonb_build_object('material', count(*) filter (where solved_by = 'material'), 'manpower', count(*) filter (where solved_by = 'manpower'),
        'cost_before', coalesce(sum(material_cost_before), 0), 'cost_after', coalesce(sum(material_cost_after), 0))
      from cm_requests where status = 'closed' and closed_at >= s and closed_at < e),
    'material_by_building', coalesce((select jsonb_agg(jsonb_build_object('k', b, 'v', v) order by v desc)
        from (select coalesce(nullif(building, ''), '—') b, sum(material_cost_after) v from cm_requests
              where status = 'closed' and solved_by = 'material' and closed_at >= s and closed_at < e group by 1 order by 2 desc limit 8) x), '[]'::jsonb),
    'wo_by_contractor', coalesce((select jsonb_agg(jsonb_build_object('k', name, 'opened', n, 'closed', c) order by name)
        from (select c2.name, count(*) n, count(*) filter (where w.status = 'closed') c from work_orders w join contractors c2 on c2.id = w.contractor_id
              where w.created_at >= s and w.created_at < e group by 1) x), '[]'::jsonb),
    'sr_by_status', coalesce((select jsonb_agg(jsonb_build_object('k', status, 'n', n) order by n desc)
        from (select status, count(*) n from fm_cases where kind = 'sr' and created_at >= s and created_at < e group by 1) x), '[]'::jsonb),
    'sr_by_source', coalesce((select jsonb_agg(jsonb_build_object('k', coalesce(source, '—'), 'n', n) order by n desc)
        from (select source, count(*) n from fm_cases where kind = 'sr' and created_at >= s and created_at < e group by 1) x), '[]'::jsonb),
    'leak_by_status', coalesce((select jsonb_agg(jsonb_build_object('k', status, 'n', n) order by n desc)
        from (select status, count(*) n from fm_cases where kind = 'leak' and created_at >= s and created_at < e group by 1) x), '[]'::jsonb),
    'dlp_pqa_by_status', coalesce((select jsonb_agg(jsonb_build_object('k', kind || ' · ' || status, 'n', n) order by kind, n desc)
        from (select kind, status, count(*) n from fm_cases where kind in ('dlp','pqa') and created_at >= s and created_at < e group by 1, 2) x), '[]'::jsonb),
    'open_now', (select jsonb_build_object('leak', count(*) filter (where kind = 'leak'), 'sr', count(*) filter (where kind = 'sr'),
        'dlp', count(*) filter (where kind = 'dlp'), 'pqa', count(*) filter (where kind = 'pqa'),
        'pending_customer', count(*) filter (where status = 'pending_customer'),
        'wrong_or_dup', count(*) filter (where review_status in ('wrong_category','duplicate','out_of_scope')))
      from fm_cases where status not in ('done','verified','closed')),
    'walk', (select jsonb_build_object('rounds', count(*), 'faults', coalesce(sum(fault_count), 0), 'ok', coalesce(sum(ok_count), 0))
      from walk_rounds where walk_date >= s and walk_date < e),
    'walk_by_week', coalesce((select jsonb_agg(jsonb_build_object('k', 'W' || w, 'rounds', n, 'faults', f) order by w)
        from (select ((extract(day from walk_date)::int - 1) / 7 + 1) w, count(*) n, coalesce(sum(fault_count), 0) f from walk_rounds where walk_date >= s and walk_date < e group by 1) x), '[]'::jsonb),
    'fault_categories', coalesce((select jsonb_agg(jsonb_build_object('k', check_item, 'n', n) order by n desc)
        from (select f.check_item, count(*) n from walk_faults f join walk_rounds r on r.id = f.round_id
              where r.walk_date >= s and r.walk_date < e group by 1 order by 2 desc limit 8) x), '[]'::jsonb),
    'attendance', (select jsonb_build_object('present', count(*) filter (where status = 'present'), 'absent', count(*) filter (where status = 'absent'), 'leave', count(*) filter (where status = 'leave'))
      from attendance where att_date >= s and att_date < e),
    'inventory', (select jsonb_build_object('items', count(*), 'low', count(*) filter (where qty <= min_qty), 'value', coalesce(sum(qty * coalesce(unit_cost, 0)), 0)) from inv_items where active),
    'pay_by_stage', coalesce((select jsonb_agg(jsonb_build_object('k', stage, 'n', n, 'amount', a) order by o)
        from (select stage, count(*) n, sum(amount_after) a, array_position(array['not_submitted','pr','po_draft','po_confirmed','invoiced','submitted','paid'], stage) o
              from pay_requests where stage <> 'paid' or paid_at >= s and paid_at < e group by 1) x), '[]'::jsonb),
    'pay', (select jsonb_build_object('paid_n', count(*) filter (where stage = 'paid' and paid_at >= s and paid_at < e),
        'paid_amount', coalesce(sum(amount_after) filter (where stage = 'paid' and paid_at >= s and paid_at < e), 0),
        'outstanding', coalesce(sum(amount_after) filter (where stage <> 'paid'), 0),
        'late', count(*) filter (where stage <> 'paid' and stage_since + (case stage when 'not_submitted' then 4 when 'pr' then 10 when 'po_draft' then 5 when 'po_confirmed' then 7 when 'invoiced' then 4 else 14 end || ' days')::interval < now()))
      from pay_requests),
    'quote_by_stage', coalesce((select jsonb_agg(jsonb_build_object('k', stage, 'n', n) order by o)
        from (select stage, count(*) n, array_position(array['request','quoted','approved','pr','po_draft','po_confirmed','executing','invoiced','paid'], stage) o
              from quotations where stage <> 'cancelled' group by 1) x), '[]'::jsonb),
    'top_breach', (select reason from (select reason, count(*) n from sla_breaches where created_at >= s and created_at < e group by 1 order by 2 desc limit 1) x)
  ) into r;
  return r;
end;
$$ language plpgsql stable security definer set search_path = public;
revoke execute on function fm_monthly_deck(date) from anon, public;
grant execute on function fm_monthly_deck(date) to authenticated;
