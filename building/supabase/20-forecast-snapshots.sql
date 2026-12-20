-- Building: لقطات يومية + اتجاهات شهرية + توقع المخاطر + خطة بكرة. شغّله بعد 19-building-360.sql.
-- آمن لو اتشغل أكتر من مرة. التوقع بيسحب من بيانات النظام لوحده وبيتحسّن مع تراكم الداتا.
create table if not exists daily_snapshots (
  snap_date date primary key,
  data jsonb not null,
  created_at timestamptz not null default now()
);
alter table daily_snapshots enable row level security;
grant select on daily_snapshots to authenticated;
drop policy if exists snap_read on daily_snapshots;
create policy snap_read on daily_snapshots for select to authenticated using (ppm_is_active());

-- بتتاخد أوتوماتيك أول ما أي حد من الفريق يفتح الداشبورد أو التقارير (مرة في اليوم، وبتتحدث لو اتكررت)
create or replace function take_snapshot() returns void as $$
begin
  if not ppm_is_active() then return; end if;
  insert into daily_snapshots(snap_date, data)
  select cairo_today(), jsonb_build_object(
    'cm_open', (select count(*) from cm_requests where status <> 'closed'),
    'cm_late', (select count(*) from cm_requests where status <> 'closed' and due_at is not null and due_at < now()),
    'ppm_late', (select count(*) from ppm_tasks where status = 'pending' and due_date < cairo_today()),
    'ppm_today_total', (select count(*) from ppm_tasks where due_date = cairo_today()),
    'ppm_today_done', (select count(*) from ppm_tasks where due_date = cairo_today() and status = 'done'),
    'sr_open', (select count(*) from fm_cases where kind = 'sr' and status not in ('done','verified','closed')),
    'sr_pending_customer', (select count(*) from fm_cases where kind = 'sr' and status = 'pending_customer'),
    'sr_done', (select count(*) from fm_cases where kind = 'sr' and status = 'done'),
    'sr_verified', (select count(*) from fm_cases where kind = 'sr' and status in ('verified','closed')),
    'leak_open', (select count(*) from fm_cases where kind = 'leak' and status not in ('done','verified','closed')),
    'dlp_open', (select count(*) from fm_cases where kind in ('dlp','pqa') and status not in ('done','verified','closed')),
    'wo_open', (select count(*) from work_orders where status <> 'closed'),
    'pay_outstanding', (select coalesce(sum(amount_after), 0) from pay_requests where stage <> 'paid'),
    'inv_low', (select count(*) from inv_items where active and qty <= min_qty)
  )
  on conflict (snap_date) do update set data = excluded.data;
end;
$$ language plpgsql security definer set search_path = public;

create or replace function trend_report() returns jsonb as $$
  select jsonb_build_object(
    'history_since', (select min(snap_date) from daily_snapshots),
    'snapshots', coalesce((select jsonb_agg(jsonb_build_object('d', snap_date, 'data', data) order by snap_date)
        from (select * from daily_snapshots order by snap_date desc limit 31) s), '[]'::jsonb),
    'cm_monthly', coalesce((select jsonb_agg(to_jsonb(q) order by q.month desc) from (
        select to_char(created_at at time zone 'Africa/Cairo', 'YYYY-MM') as month, count(*) as opened,
          count(*) filter (where status = 'closed') as closed,
          count(*) filter (where status = 'closed' and due_at is not null and closed_at <= due_at) as sla_met,
          count(*) filter (where status = 'closed' and due_at is not null) as sla_total
        from cm_requests group by 1 order by 1 desc limit 12) q), '[]'::jsonb),
    'cases_monthly', coalesce((select jsonb_agg(to_jsonb(q) order by q.month desc, q.kind) from (
        select to_char(created_at at time zone 'Africa/Cairo', 'YYYY-MM') as month, kind, count(*) as opened,
          count(*) filter (where status = 'done') as done,
          count(*) filter (where status in ('verified','closed')) as verified
        from fm_cases group by 1, kind order by 1 desc limit 48) q), '[]'::jsonb)
  );
$$ language sql stable security invoker set search_path = public;

create or replace function risk_forecast() returns jsonb as $$
  with first as (
    select least(coalesce((select min(created_at at time zone 'Africa/Cairo')::date from cm_requests), cairo_today()),
                 coalesce((select min(snap_date) from daily_snapshots), cairo_today())) as d
  ),
  hist as (select (cairo_today() - (select d from first) + 1) as full_days),
  win as (select greatest(14, least(90, (select full_days from hist))) as n),
  cmh as (
    select building, count(*) n90,
      count(*) filter (where created_at >= now() - interval '7 days') l7,
      count(*) filter (where created_at < now() - interval '7 days' and created_at >= now() - interval '14 days') p7
    from cm_requests where created_at >= now() - interval '90 days' group by building),
  cmo as (
    select building, count(*) filter (where status <> 'closed') open_n,
      count(*) filter (where status <> 'closed' and due_at is not null and due_at < now()) late_n,
      count(*) filter (where status <> 'closed' and due_at is not null and due_at >= now() and due_at < now() + interval '48 hours') soon_n
    from cm_requests group by building),
  pp as (
    select building, count(*) filter (where status = 'pending' and due_date < cairo_today()) late_n,
      count(*) filter (where status = 'pending' and due_date between cairo_today() and cairo_today() + 7) due7
    from ppm_tasks group by building),
  cs as (
    select building, count(*) filter (where status not in ('done','verified','closed')) open_n,
      count(*) filter (where status not in ('done','verified','closed') and last_movement_at < now() - interval '7 days') stale_n,
      count(*) filter (where status not in ('done','verified','closed') and next_date is not null and next_date <= cairo_today() + 7) due7
    from fm_cases group by building),
  rows as (
    select b.code as building,
      coalesce(cmo.open_n,0) cm_open, coalesce(cmo.late_n,0) cm_late, coalesce(cmo.soon_n,0) cm_soon,
      round(7.0 * coalesce(cmh.n90,0) / (select n from win), 1) cm_expected_7d,
      coalesce(cmh.l7,0) - coalesce(cmh.p7,0) cm_trend,
      coalesce(pp.late_n,0) ppm_late, coalesce(pp.due7,0) ppm_due7,
      coalesce(cs.open_n,0) cases_open, coalesce(cs.stale_n,0) cases_stale, coalesce(cs.due7,0) cases_due7
    from ppm_buildings b left join cmo on cmo.building=b.code left join cmh on cmh.building=b.code
      left join pp on pp.building=b.code left join cs on cs.building=b.code),
  scored as (
    select rows.*, round((cm_late*5 + cm_soon*3 + cm_open + cm_expected_7d*2 + greatest(cm_trend,0)*2
        + ppm_late*2 + ppm_due7*0.3 + cases_stale*3 + cases_due7)::numeric, 1) as score from rows)
  select jsonb_build_object(
    'history_days', (select full_days from hist),
    'confidence', case when (select full_days from hist) < 14 then 'low' when (select full_days from hist) < 45 then 'medium' else 'high' end,
    'buildings', coalesce((select jsonb_agg(to_jsonb(s) || jsonb_build_object('level', case when score >= 30 then 'high' when score >= 12 then 'medium' else 'low' end) order by score desc, building) from scored s), '[]'::jsonb)
  );
$$ language sql stable security invoker set search_path = public;

create or replace function tomorrow_plan() returns jsonb as $$
  select jsonb_build_object(
    'date', cairo_today() + 1,
    'ppm', coalesce((select jsonb_agg(jsonb_build_object('building', building, 'n', n, 'late', late_n) order by building) from (
        select building, count(*) filter (where due_date = cairo_today() + 1 and status = 'pending') n,
               count(*) filter (where due_date < cairo_today() + 1 and status = 'pending') late_n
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

revoke execute on function take_snapshot(), trend_report(), risk_forecast(), tomorrow_plan() from anon, public;
grant execute on function take_snapshot(), trend_report(), risk_forecast(), tomorrow_plan() to authenticated;
