-- Building: مركز القيادة — ملخص الصباح، أعمار الشغل، ملف كل مهندس/فني، توزيع بكرة، اقتراح التكليف، جودة القفل، الوحدات المتكررة.
-- للقراءة بس. شغّله بعد 22-fm-permissions.sql. آمن لو اتشغل أكتر من مرة.

create or replace function _staff_gate() returns void as $$
begin
  if not ppm_is_active() then raise exception 'غير مصرح'; end if;
end;
$$ language plpgsql stable security definer set search_path = public;

-- 1) ملخص الصباح
create or replace function morning_brief() returns jsonb as $$
declare t date := cairo_today(); r jsonb;
begin
  perform _staff_gate();
  select jsonb_build_object(
    'date', t,
    'ppm_today', (select jsonb_build_object('total', count(*), 'done', count(*) filter (where status = 'done'),
        'pending', count(*) filter (where status = 'pending')) from ppm_tasks where due_date = t),
    'ppm_late', (select count(*) from ppm_tasks where status = 'pending' and due_date < t),
    'cm_open', (select count(*) from cm_requests where status <> 'closed'),
    'cm_late', (select count(*) from cm_requests where status <> 'closed' and due_at is not null and due_at < now()),
    'cm_due_today', (select count(*) from cm_requests where status <> 'closed' and due_at is not null
        and (due_at at time zone 'Africa/Cairo')::date = t and due_at >= now()),
    'cases_due', (select count(*) from fm_cases where status not in ('done','verified','closed') and next_date is not null and next_date <= t),
    'cases_to_verify', (select count(*) from fm_cases where status = 'done'),
    'wo_open', (select count(*) from work_orders where status <> 'closed'),
    'wo_no_update', (select count(*) from work_orders w where w.status <> 'closed'
        and not exists (select 1 from work_order_updates u where u.wo_id = w.id and u.update_date = t)),
    'pay_late', (select count(*) from pay_requests where stage <> 'paid' and stage_since + (case stage when 'not_submitted' then 4 when 'pr' then 10
        when 'po_draft' then 5 when 'po_confirmed' then 7 when 'invoiced' then 4 else 14 end || ' days')::interval < now()),
    'inv_low', (select count(*) from inv_items where active and qty <= min_qty),
    'attendance', (select jsonb_build_object(
        'present', count(*) filter (where status = 'present'), 'absent', count(*) filter (where status = 'absent'),
        'leave', count(*) filter (where status = 'leave'),
        'unmarked', (select count(*) from profiles p where p.active and p.role in ('engineer','technician')) - count(*))
      from attendance where att_date = t),
    'rotation', coalesce((select jsonb_agg(jsonb_build_object('name', p.full_name, 'building', ro.building) order by p.full_name)
        from rotation ro join profiles p on p.id = ro.user_id where ro.week_start = week_start(t)), '[]'::jsonb),
    'yesterday', jsonb_build_object(
        'cm_closed', (select count(*) from cm_requests where status = 'closed' and (closed_at at time zone 'Africa/Cairo')::date = t - 1),
        'ppm_done', (select count(*) from ppm_tasks where status = 'done' and (done_at at time zone 'Africa/Cairo')::date = t - 1),
        'walks', (select count(*) from walk_rounds where walk_date = t - 1))
  ) into r;
  return r;
end;
$$ language plpgsql stable security definer set search_path = public;

-- 2) أعمار الشغل المفتوح
create or replace function aging() returns jsonb as $$
declare r jsonb;
begin
  perform _staff_gate();
  with items as (
    select 'cm' as src, created_at as at, 'CM — ' || coalesce(building, '') || ' — ' || coalesce(problem, '') as label from cm_requests where status <> 'closed'
    union all select 'case', created_at, upper(kind) || '-' || case_no || ' — ' || coalesce(building, '') || ' — ' || left(description, 40) from fm_cases where status not in ('done','verified','closed')
    union all select 'wo', created_at, 'أمر #' || wo_no || ' — ' || building || ' — ' || left(scope, 40) from work_orders where status <> 'closed'
    union all select 'pay', created_at, 'دفع #' || ref_no || ' — ' || left(description, 40) from pay_requests where stage <> 'paid'
  ), b as (
    select src, label, extract(epoch from now() - at) / 86400 as age,
      case when now() - at < interval '3 days' then 'd0' when now() - at < interval '8 days' then 'd3'
           when now() - at < interval '15 days' then 'd8' when now() - at < interval '31 days' then 'd15' else 'd30' end as bucket
    from items)
  select jsonb_build_object(
    'buckets', coalesce((select jsonb_agg(jsonb_build_object('src', src, 'bucket', bucket, 'n', n)) from (select src, bucket, count(*) n from b group by 1, 2) x), '[]'::jsonb),
    'oldest', coalesce((select jsonb_agg(jsonb_build_object('src', src, 'label', label, 'age', floor(age))) from (select * from b order by age desc limit 12) y), '[]'::jsonb)
  ) into r;
  return r;
end;
$$ language plpgsql stable security definer set search_path = public;

-- 3) ملف كل مهندس/فني
create or replace function engineer_360() returns jsonb as $$
begin
  perform _staff_gate();
  return coalesce((select jsonb_agg(x order by x->>'name') from (
    select jsonb_build_object(
      'id', p.id, 'name', p.full_name, 'role', p.role,
      'cm_open', (select count(*) from cm_requests c where c.responsible = p.id and c.status <> 'closed'),
      'cm_late', (select count(*) from cm_requests c where c.responsible = p.id and c.status <> 'closed' and c.due_at is not null and c.due_at < now()),
      'cm_closed_30', (select count(*) from cm_requests c where c.closed_by = p.id and c.closed_at >= now() - interval '30 days'),
      'sla_met_30', (select count(*) from cm_requests c where c.closed_by = p.id and c.closed_at >= now() - interval '30 days' and c.due_at is not null and c.closed_at <= c.due_at),
      'sla_total_30', (select count(*) from cm_requests c where c.closed_by = p.id and c.closed_at >= now() - interval '30 days' and c.due_at is not null),
      'cases_open', (select count(*) from fm_cases f where f.owner = p.id and f.status not in ('done','verified','closed')),
      'cases_stale', (select count(*) from fm_cases f where f.owner = p.id and f.status not in ('done','verified','closed') and f.last_movement_at < now() - interval '7 days'),
      'ppm_done_30', (select count(*) from ppm_tasks t where t.done_by = p.id and t.status = 'done' and t.done_at >= now() - interval '30 days'),
      'walks_30', (select count(*) from walk_rounds w where w.created_by = p.id and w.walk_date >= cairo_today() - 30),
      'present_30', (select count(*) from attendance a where a.user_id = p.id and a.status = 'present' and a.att_date >= cairo_today() - 30),
      'absent_30', (select count(*) from attendance a where a.user_id = p.id and a.status = 'absent' and a.att_date >= cairo_today() - 30),
      'building_now', (select ro.building from rotation ro where ro.user_id = p.id and ro.week_start = week_start(cairo_today()))
    ) x
    from profiles p where p.active and p.role in ('engineer', 'technician', 'admin')) q), '[]'::jsonb);
end;
$$ language plpgsql stable security definer set search_path = public;

-- 4) اقتراح التكليف: الأقل حِمل، والموجود النهارده، ومن عليه دور المبنى
create or replace function suggest_assignee(p_building text default null) returns jsonb as $$
begin
  perform _staff_gate();
  return coalesce((select jsonb_agg(x order by (x->>'rank')::int, (x->>'load')::int, x->>'name') from (
    select jsonb_build_object(
      'id', p.id, 'name', p.full_name,
      'load', (select count(*) from cm_requests c where c.responsible = p.id and c.status <> 'closed')
            + (select count(*) from fm_cases f where f.owner = p.id and f.status not in ('done','verified','closed')),
      'available', coalesce((select a.status = 'present' from attendance a where a.att_date = cairo_today() and a.user_id = p.id), true),
      'in_rotation', exists (select 1 from rotation ro where ro.user_id = p.id and ro.week_start = week_start(cairo_today()) and ro.building = p_building),
      'rank', (case when coalesce((select a.status = 'present' from attendance a where a.att_date = cairo_today() and a.user_id = p.id), true) then 0 else 2 end)
            + (case when exists (select 1 from rotation ro where ro.user_id = p.id and ro.week_start = week_start(cairo_today()) and ro.building = p_building) then 0 else 1 end)
    ) x
    from profiles p where p.active and p.role in ('engineer', 'technician')) q), '[]'::jsonb);
end;
$$ language plpgsql stable security definer set search_path = public;

-- 5) توزيع شغل بكرة على الناس (حسب الدوران، وغيره الأقل حِمل)
create or replace function tomorrow_assignment() returns jsonb as $$
declare t date := cairo_today() + 1; r jsonb;
begin
  perform _staff_gate();
  with work as (
    select building, count(*) filter (where kind = 'ppm') ppm_n, count(*) filter (where kind = 'cm') cm_n, count(*) filter (where kind = 'case') case_n
    from (
      select building, 'ppm' kind from ppm_tasks where status = 'pending' and due_date <= t
      union all select building, 'cm' from cm_requests where status <> 'closed' and due_at is not null and due_at < (t + 1)::timestamp at time zone 'Africa/Cairo'
      union all select building, 'case' from fm_cases where status not in ('done','verified','closed') and next_date is not null and next_date <= t and building is not null
    ) u where building is not null group by building),
  avail as (
    select p.id, p.full_name,
      (select count(*) from cm_requests c where c.responsible = p.id and c.status <> 'closed') +
      (select count(*) from fm_cases f where f.owner = p.id and f.status not in ('done','verified','closed')) as load
    from profiles p where p.active and p.role in ('engineer', 'technician')
      and not exists (select 1 from attendance a where a.att_date = t and a.user_id = p.id and a.status in ('absent', 'leave'))),
  pick as (
    select w.*,
      coalesce(
        (select jsonb_build_object('id', a.id, 'name', a.full_name, 'reason', 'rotation') from rotation ro join avail a on a.id = ro.user_id
          where ro.week_start = week_start(t) and ro.building = w.building limit 1),
        (select jsonb_build_object('id', a.id, 'name', a.full_name, 'reason', 'load') from avail a order by a.load, a.full_name limit 1),
        jsonb_build_object('id', null, 'name', null, 'reason', 'none')) as who
    from work w)
  select jsonb_build_object('date', t, 'rows', coalesce(jsonb_agg(jsonb_build_object('building', building, 'ppm', ppm_n, 'cm', cm_n, 'cases', case_n, 'who', who) order by building), '[]'::jsonb))
  into r from pick;
  return r;
end;
$$ language plpgsql stable security definer set search_path = public;

-- 6) جودة القفل (آخر 30 يوم): صورة 30 + ملاحظة 20 + تحديد الحل 20 + في الميعاد 30
create or replace function closure_quality() returns jsonb as $$
declare r jsonb;
begin
  perform _staff_gate();
  with c as (
    select id, closed_by, building, problem, closed_at,
      (nullif(close_photo_url, '') is not null) as has_photo,
      (length(btrim(coalesce(close_note, ''))) >= 10) as has_note,
      (solved_by is not null) as has_solution,
      (due_at is null or closed_at <= due_at) as on_time
    from cm_requests where status = 'closed' and closed_at >= now() - interval '30 days'),
  s as (select c.*, (case when has_photo then 30 else 0 end + case when has_note then 20 else 0 end
        + case when has_solution then 20 else 0 end + case when on_time then 30 else 0 end) as score from c)
  select jsonb_build_object(
    'closed', (select count(*) from s),
    'score', (select round(avg(score)) from s),
    'photo_pct', (select round(100.0 * count(*) filter (where has_photo) / nullif(count(*), 0)) from s),
    'note_pct', (select round(100.0 * count(*) filter (where has_note) / nullif(count(*), 0)) from s),
    'solution_pct', (select round(100.0 * count(*) filter (where has_solution) / nullif(count(*), 0)) from s),
    'ontime_pct', (select round(100.0 * count(*) filter (where on_time) / nullif(count(*), 0)) from s),
    'by_person', coalesce((select jsonb_agg(jsonb_build_object('name', p.full_name, 'closed', n, 'score', sc) order by sc) from (
        select closed_by, count(*) n, round(avg(score)) sc from s group by closed_by) x left join profiles p on p.id = x.closed_by), '[]'::jsonb),
    'weak', coalesce((select jsonb_agg(jsonb_build_object('building', building, 'problem', problem, 'score', score, 'closed_at', closed_at)) from (
        select * from s where score < 70 order by score, closed_at desc limit 10) w), '[]'::jsonb)
  ) into r;
  return r;
end;
$$ language plpgsql stable security definer set search_path = public;

-- 7) الأماكن/الوحدات اللي أعطالها بتتكرر
create or replace function repeat_watch() returns jsonb as $$
begin
  perform _staff_gate();
  return jsonb_build_object(
    'places', coalesce((select jsonb_agg(to_jsonb(q) order by q.n desc) from (
        select building, location, count(*) n, max(created_at) last_at, array_agg(distinct problem) problems
        from cm_requests where created_at >= now() - interval '60 days' and building is not null and location is not null
        group by building, location having count(*) >= 3 limit 30) q), '[]'::jsonb),
    'units', coalesce((select jsonb_agg(to_jsonb(q) order by q.n desc) from (
        select building, unit, count(*) n, max(created_at) last_at, array_agg(distinct kind) kinds
        from fm_cases where created_at >= now() - interval '90 days' and unit is not null and unit <> ''
        group by building, unit having count(*) >= 2 limit 30) q), '[]'::jsonb));
end;
$$ language plpgsql stable security definer set search_path = public;

revoke execute on function morning_brief(), aging(), engineer_360(), suggest_assignee(text), tomorrow_assignment(), closure_quality(), repeat_watch(), _staff_gate() from anon, public;
grant execute on function morning_brief(), aging(), engineer_360(), suggest_assignee(text), tomorrow_assignment(), closure_quality(), repeat_watch() to authenticated;
