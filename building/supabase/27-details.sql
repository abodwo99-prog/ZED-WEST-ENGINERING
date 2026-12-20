-- Building: الدفعة 4 — قرارات مراجعة أكتر، خانة «النظام» في CM، صرف المخزن على مبنى/وحدة/مركز تكلفة،
-- نشاط آخر 14 يوم، تقادم الفواتير، ودرجات تصعيد التأخير.
-- شغّله بعد 26-batch3.sql. آمن لو اتشغل أكتر من مرة.

-- 1) قرارات المراجعة
alter table fm_cases drop constraint if exists fm_cases_review_status_check;
alter table fm_cases add constraint fm_cases_review_status_check
  check (review_status in ('keep','escalate','close_candidate','needs_info','wrong_category','duplicate','needs_visit','out_of_scope'));

create or replace function case_review(p_id uuid, p_decision text, p_note text default null) returns void as $$
begin
  if not ppm_can_work() then raise exception 'غير مصرح'; end if;
  if p_decision not in ('keep','escalate','close_candidate','needs_info','wrong_category','duplicate','needs_visit','out_of_scope') then raise exception 'قرار مراجعة غير صالح'; end if;
  update fm_cases set review_status = p_decision, reviewed_at = now(), reviewed_by = auth.uid() where id = p_id;
  if not found then raise exception 'الحالة غير موجودة'; end if;
  insert into fm_case_events (case_id, created_by, status, note)
  select id, auth.uid(), status, 'مراجعة: ' || case p_decision when 'keep' then 'ما زالت سارية' when 'escalate' then 'تصعيد' when 'close_candidate' then 'خلصانة ومحتاجة قفل'
      when 'needs_info' then 'مستنية العميل' when 'wrong_category' then 'تصنيف غلط' when 'duplicate' then 'مكررة' when 'needs_visit' then 'محتاجة زيارة' else 'خارج نطاقنا' end
      || coalesce(' — ' || nullif(btrim(p_note), ''), '')
  from fm_cases where id = p_id;
end;
$$ language plpgsql security definer set search_path = public;

-- 2) خانة النظام في شغلانة CM
alter table cm_requests add column if not exists system text;

-- 3) صرف المخزن على مبنى ووحدة ومركز تكلفة
alter table inv_moves add column if not exists building text;
alter table inv_moves add column if not exists unit text;
alter table inv_moves add column if not exists cost_center text;

create or replace function inv_move_ex(
  p_item uuid, p_kind text, p_qty numeric, p_cost numeric default null, p_supplier text default null,
  p_reference text default null, p_notes text default null,
  p_building text default null, p_unit text default null, p_cost_center text default null
) returns numeric as $$
declare bal numeric; mid uuid;
begin
  bal := inv_move(p_item, p_kind, p_qty, p_cost, p_supplier, p_reference, p_notes);
  select id into mid from inv_moves where item_id = p_item order by created_at desc, id desc limit 1;
  update inv_moves set building = nullif(btrim(coalesce(p_building, '')), ''), unit = nullif(btrim(coalesce(p_unit, '')), ''),
    cost_center = nullif(btrim(coalesce(p_cost_center, '')), '') where id = mid;
  return bal;
end;
$$ language plpgsql security definer set search_path = public;
revoke execute on function inv_move_ex(uuid, text, numeric, numeric, text, text, text, text, text, text) from anon, public;
grant execute on function inv_move_ex(uuid, text, numeric, numeric, text, text, text, text, text, text) to authenticated;

-- 4) نشاط آخر 14 يوم
create or replace function activity_14d() returns jsonb as $$
begin
  perform _staff_gate();
  return coalesce((select jsonb_agg(jsonb_build_object('day', d, 'cm_new', cn, 'cm_closed', cc, 'case_moves', cm, 'ppm_done', pd, 'paid', pp) order by d)
    from (select d::date d,
      (select count(*) from cm_requests where (created_at at time zone 'Africa/Cairo')::date = d::date) cn,
      (select count(*) from cm_requests where (closed_at at time zone 'Africa/Cairo')::date = d::date) cc,
      (select count(*) from fm_case_events where (created_at at time zone 'Africa/Cairo')::date = d::date) cm,
      (select count(*) from ppm_tasks where status = 'done' and (done_at at time zone 'Africa/Cairo')::date = d::date) pd,
      (select count(*) from pay_requests where (paid_at at time zone 'Africa/Cairo')::date = d::date) pp
     from generate_series(cairo_today() - 13, cairo_today(), interval '1 day') d) x), '[]'::jsonb);
end;
$$ language plpgsql stable security definer set search_path = public;

-- 5) تقادم الفواتير (مفوتر ولسه مدفعش)
create or replace function invoice_aging() returns jsonb as $$
begin
  perform _staff_gate();
  return (select jsonb_build_object(
    'buckets', coalesce(jsonb_agg(jsonb_build_object('bucket', b, 'n', n, 'amount', amt) order by o), '[]'::jsonb),
    'total_n', coalesce(sum(n), 0), 'total_amount', coalesce(sum(amt), 0))
  from (select case when age <= 7 then '0-7 أيام' when age <= 14 then '8-14 يوم' when age <= 30 then '15-30 يوم' else 'أكتر من 30 يوم' end b,
          case when age <= 7 then 1 when age <= 14 then 2 when age <= 30 then 3 else 4 end o,
          count(*) n, sum(amount_after) amt
        from (select amount_after, extract(day from now() - stage_since) age from pay_requests where stage in ('invoiced','submitted')) a
        group by 1, 2) z);
end;
$$ language plpgsql stable security definer set search_path = public;

-- 6) المتأخر + درجة التصعيد (1 = عدّى المهلة، 2 = ضعف المهلة، 3 = 3 أضعاف)
create or replace function breach_list() returns jsonb as $$
declare r jsonb;
begin
  perform _staff_gate();
  with late as (
    select 'cm' as t, id, 'CM — ' || coalesce(building, '') || ' — ' || left(problem, 40) as label, due_at as due,
      least(3, floor(extract(epoch from now() - created_at) / nullif(extract(epoch from due_at - created_at), 0)))::int as tier
      from cm_requests where status <> 'closed' and due_at is not null and due_at < now()
    union all select 'case', id, upper(kind) || '-' || case_no || ' — ' || coalesce(building, '') || ' — ' || left(description, 40), next_date::timestamptz,
      least(3, 1 + floor(extract(epoch from cairo_today()::timestamptz - next_date::timestamptz) / (7 * 86400)))::int
      from fm_cases where status not in ('done','verified','closed') and next_date is not null and next_date < cairo_today()
    union all select 'pay', id, 'دفع #' || ref_no || ' — ' || left(description, 40), x.due, least(3, floor(extract(epoch from now() - stage_since) / (x.days * 86400)))::int
      from (select p.*, (case stage when 'not_submitted' then 4 when 'pr' then 10 when 'po_draft' then 5 when 'po_confirmed' then 7 when 'invoiced' then 4 else 14 end) days from pay_requests p where stage <> 'paid') pr
      cross join lateral (select pr.stage_since + (pr.days || ' days')::interval as due, pr.days) x
      where x.due < now()
    union all select 'quote', id, 'عرض #' || q_no || ' — ' || left(description, 40), stage_since + interval '7 days',
      least(3, floor(extract(epoch from now() - stage_since) / (7 * 86400)))::int
      from quotations where stage not in ('paid','cancelled') and stage_since + interval '7 days' < now()
  )
  select jsonb_build_object(
    'items', coalesce((select jsonb_agg(jsonb_build_object('type', l.t, 'id', l.id, 'label', l.label, 'due', l.due, 'tier', greatest(1, l.tier),
        'reason', b.reason, 'route', b.route, 'note', b.note) order by greatest(1, l.tier) desc, l.due) from late l
        left join lateral (select * from sla_breaches s where s.ref_type = l.t and s.ref_id = l.id order by s.created_at desc limit 1) b on true), '[]'::jsonb),
    'by_reason', coalesce((select jsonb_agg(jsonb_build_object('reason', reason, 'n', n) order by n desc)
        from (select reason, count(*) n from sla_breaches group by reason) x), '[]'::jsonb)
  ) into r;
  return r;
end;
$$ language plpgsql stable security definer set search_path = public;
