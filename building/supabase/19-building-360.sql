-- Building: ملف كل مبنى (Building 360) + درجة المخاطر. للقراءة بس. شغّله بعد 18-reports.sql. آمن لو اتشغل أكتر من مرة.
create or replace function building_360() returns jsonb as $$
  with b as (select code from ppm_buildings),
  cm as (select building, count(*) filter (where status <> 'closed') open_n,
           count(*) filter (where status <> 'closed' and due_at is not null and due_at < now()) late_n
         from cm_requests group by building),
  pp as (select building, count(*) filter (where status = 'pending' and due_date < cairo_today()) late_n,
           count(*) filter (where status = 'not_done' and due_date >= cairo_today() - 30) missed_n
         from ppm_tasks group by building),
  cs as (select building, count(*) filter (where status not in ('done','verified','closed')) open_n,
           count(*) filter (where status not in ('done','verified','closed') and last_movement_at < now() - interval '7 days') stale_n
         from fm_cases group by building),
  wo as (select building, count(*) filter (where status <> 'closed') open_n from work_orders group by building)
  select coalesce(jsonb_agg(x order by (x->>'risk')::int desc, x->>'building'), '[]'::jsonb) from (
    select jsonb_build_object(
      'building', b.code,
      'cm_open', coalesce(cm.open_n, 0), 'cm_late', coalesce(cm.late_n, 0),
      'ppm_late', coalesce(pp.late_n, 0), 'ppm_missed', coalesce(pp.missed_n, 0),
      'cases_open', coalesce(cs.open_n, 0), 'cases_stale', coalesce(cs.stale_n, 0),
      'wo_open', coalesce(wo.open_n, 0),
      'risk', coalesce(cm.late_n, 0) * 5 + coalesce(cm.open_n, 0) * 1 + coalesce(pp.late_n, 0) * 2
              + coalesce(pp.missed_n, 0) * 2 + coalesce(cs.stale_n, 0) * 3 + coalesce(cs.open_n, 0) * 1 + coalesce(wo.open_n, 0) * 1
    ) x
    from b left join cm on cm.building = b.code left join pp on pp.building = b.code
           left join cs on cs.building = b.code left join wo on wo.building = b.code
  ) q;
$$ language sql stable security invoker set search_path = public;

revoke execute on function building_360() from anon, public;
grant execute on function building_360() to authenticated;
