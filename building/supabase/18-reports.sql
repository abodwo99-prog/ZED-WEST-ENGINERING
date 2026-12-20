-- Building: التقرير الشهري (للقراءة بس). شغّله بعد 17-alarms-v2.sql. آمن لو اتشغل أكتر من مرة.
create or replace function monthly_report(p_month date) returns jsonb as $$
  with m as (
    select date_trunc('month', p_month)::date as s,
           (date_trunc('month', p_month) + interval '1 month')::date as e
  )
  select jsonb_build_object(
    'month', (select s from m),
    'ppm', (select jsonb_build_object(
        'total', count(*), 'done', count(*) filter (where t.status = 'done'),
        'not_done', count(*) filter (where t.status = 'not_done'),
        'pending', count(*) filter (where t.status = 'pending'))
      from ppm_tasks t, m where t.due_date >= m.s and t.due_date < m.e),
    'cm', (select jsonb_build_object(
        'opened', count(*),
        'closed', count(*) filter (where status = 'closed'),
        'sla_met', count(*) filter (where status = 'closed' and due_at is not null and closed_at <= due_at),
        'sla_total', count(*) filter (where status = 'closed' and due_at is not null),
        'still_open', count(*) filter (where status <> 'closed'),
        'by_priority', coalesce((select jsonb_object_agg(priority, n) from (
            select c2.priority, count(*) n from cm_requests c2, m where c2.created_at >= m.s and c2.created_at < m.e group by 1) x), '{}'::jsonb))
      from cm_requests c, m where c.created_at >= m.s and c.created_at < m.e),
    'work_orders', (select jsonb_build_object('opened', count(*), 'closed', count(*) filter (where status = 'closed'))
      from work_orders w, m where w.created_at >= m.s and w.created_at < m.e),
    'cases', (select coalesce(jsonb_object_agg(kind, jsonb_build_object('opened', n, 'closed', cl)), '{}'::jsonb) from (
        select kind, count(*) n, count(*) filter (where status in ('done', 'verified', 'closed')) cl
        from fm_cases f, m where f.created_at >= m.s and f.created_at < m.e group by kind) x),
    'payments', (select jsonb_build_object(
        'count', count(*), 'paid', count(*) filter (where stage = 'paid'),
        'amount_after', coalesce(sum(amount_after), 0),
        'amount_paid', coalesce(sum(amount_after) filter (where stage = 'paid'), 0))
      from pay_requests p, m where p.created_at >= m.s and p.created_at < m.e),
    'walk', (select jsonb_build_object('rounds', count(*)) from walk_rounds r, m where r.walk_date >= m.s and r.walk_date < m.e),
    'attendance', (select jsonb_build_object('present', count(*) filter (where status = 'present'),
        'absent', count(*) filter (where status = 'absent'), 'leave', count(*) filter (where status = 'leave'))
      from attendance a, m where a.att_date >= m.s and a.att_date < m.e),
    'inventory', (select jsonb_build_object(
        'items', count(*), 'low', count(*) filter (where qty <= min_qty),
        'value', coalesce(sum(qty * coalesce(unit_cost, 0)), 0)) from inv_items where active)
  );
$$ language sql stable security invoker set search_path = public;

revoke execute on function monthly_report(date) from anon, public;
grant execute on function monthly_report(date) to authenticated;
