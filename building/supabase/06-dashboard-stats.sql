-- Building: إحصائيات لوحة التحكم (شارتات الصيانة الدورية PPM)
-- شغّل الملف مرة واحدة بعد 03-ppm.sql. آمن لو اتشغل أكتر من مرة. للقراءة بس (مفيهوش تعديل بيانات).
create or replace function ppm_dashboard() returns jsonb as $$
  with today as (select (now() at time zone 'Africa/Cairo')::date as d),
  tk as (
    select t.due_date, t.status, t.building, i.system_type
    from ppm_tasks t join ppm_items i on i.id = t.item_id
  ),
  mo as (
    select tk.* from tk, today
    where tk.due_date >= date_trunc('month', today.d)::date
      and tk.due_date < (date_trunc('month', today.d) + interval '1 month')::date
  )
  select jsonb_build_object(
    'today', (select d from today),
    'today_counts', (select jsonb_build_object(
        'done', count(*) filter (where status = 'done'),
        'not_done', count(*) filter (where status = 'not_done'),
        'pending', count(*) filter (where status = 'pending'))
      from tk, today where tk.due_date = today.d),
    'overdue', (select count(*) from tk, today where tk.status = 'pending' and tk.due_date < today.d),
    'month', (select jsonb_build_object(
        'done', count(*) filter (where status = 'done'),
        'not_done', count(*) filter (where status = 'not_done'),
        'pending', count(*) filter (where status = 'pending')) from mo),
    'days', (select coalesce(jsonb_agg(jsonb_build_object('d', x.due_date, 'done', x.done, 'not_done', x.nd, 'pending', x.p) order by x.due_date), '[]'::jsonb)
      from (select due_date,
              count(*) filter (where status = 'done') as done,
              count(*) filter (where status = 'not_done') as nd,
              count(*) filter (where status = 'pending') as p
            from tk, today
            where due_date between today.d - 13 and today.d + 7
            group by due_date) x),
    'buildings', (select coalesce(jsonb_agg(jsonb_build_object('k', x.building, 'done', x.done, 'not_done', x.nd, 'total', x.total) order by x.building), '[]'::jsonb)
      from (select building, count(*) as total,
              count(*) filter (where status = 'done') as done,
              count(*) filter (where status = 'not_done') as nd
            from mo group by building) x),
    'systems', (select coalesce(jsonb_agg(jsonb_build_object('k', x.system_type, 'done', x.done, 'not_done', x.nd, 'total', x.total) order by x.total desc), '[]'::jsonb)
      from (select system_type, count(*) as total,
              count(*) filter (where status = 'done') as done,
              count(*) filter (where status = 'not_done') as nd
            from mo group by system_type) x)
  );
$$ language sql stable;
grant execute on function ppm_dashboard() to authenticated;
