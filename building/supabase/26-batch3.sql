-- Building: الدفعة 3 — سجل التعديلات، سبب خرق المهلة، صندوق الاستثناءات، دفتر الخامات، خط السير (Pipeline)، مراجعة SR.
-- شغّله بعد 25-search-decisions.sql. آمن لو اتشغل أكتر من مرة.

-- 1) سجل التعديلات (Audit)
create table if not exists audit_log (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  table_name text not null,
  row_id text not null,
  action text not null,
  changed_by uuid,
  old_values jsonb,
  new_values jsonb
);
create index if not exists idx_audit_row on audit_log(table_name, row_id, id desc);
alter table audit_log enable row level security;
revoke all on audit_log from authenticated, anon;

create or replace function audit_row() returns trigger as $$
declare o jsonb; n jsonb; k text; oo jsonb := '{}'; nn jsonb := '{}';
begin
  if tg_op = 'INSERT' then
    insert into audit_log(table_name, row_id, action, changed_by, new_values)
    values (tg_table_name, (to_jsonb(new)->>'id'), 'insert', auth.uid(), to_jsonb(new));
    return new;
  elsif tg_op = 'UPDATE' then
    o := to_jsonb(old); n := to_jsonb(new);
    for k in select jsonb_object_keys(n) loop
      if n->k is distinct from o->k then oo := oo || jsonb_build_object(k, o->k); nn := nn || jsonb_build_object(k, n->k); end if;
    end loop;
    if nn <> '{}'::jsonb then
      insert into audit_log(table_name, row_id, action, changed_by, old_values, new_values)
      values (tg_table_name, (n->>'id'), 'update', auth.uid(), oo, nn);
    end if;
    return new;
  else
    insert into audit_log(table_name, row_id, action, changed_by, old_values)
    values (tg_table_name, (to_jsonb(old)->>'id'), 'delete', auth.uid(), to_jsonb(old));
    return old;
  end if;
end;
$$ language plpgsql security definer set search_path = public;

do $$
declare t text;
begin
  foreach t in array array['cm_requests','fm_cases','pay_requests','quotations','tracker_items','work_orders'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists trg_audit on %I', t);
      execute format('create trigger trg_audit after insert or update or delete on %I for each row execute function audit_row()', t);
    end if;
  end loop;
end $$;

create or replace function row_history(p_table text, p_id text) returns jsonb as $$
begin
  perform _staff_gate();
  if p_table not in ('cm_requests','fm_cases','pay_requests','quotations','tracker_items','work_orders') then raise exception 'جدول غير مسموح'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('at', a.created_at, 'action', a.action,
      'by', coalesce(p.full_name, '—'), 'old', a.old_values, 'new', a.new_values) order by a.id desc)
    from (select * from audit_log where table_name = p_table and row_id = p_id order by id desc limit 100) a
    left join profiles p on p.id = a.changed_by), '[]'::jsonb);
end;
$$ language plpgsql stable security definer set search_path = public;

-- 2) سبب خرق المهلة
create table if not exists sla_breaches (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by uuid references profiles(id) on delete set null,
  ref_type text not null check (ref_type in ('cm','case','pay','quote')),
  ref_id uuid not null,
  reason text not null check (reason in ('customer_access','material','approval','contractor','manpower','quotation','dependency','wrong_class','other')),
  note text,
  route text
);
create index if not exists idx_breach_ref on sla_breaches(ref_type, ref_id, created_at desc);
alter table sla_breaches enable row level security;
drop policy if exists breach_read on sla_breaches;
create policy breach_read on sla_breaches for select to authenticated using (ppm_is_active());
grant select on sla_breaches to authenticated;

create or replace function save_breach(p_type text, p_id uuid, p_reason text, p_note text default null) returns text as $$
declare v_route text;
begin
  if not ppm_can_work() then raise exception 'غير مصرح'; end if;
  if p_reason = 'other' and nullif(btrim(coalesce(p_note, '')), '') is null then raise exception 'اكتب ملاحظة لسبب «أخرى»'; end if;
  v_route := case p_reason
    when 'customer_access' then 'نسّق ميعاد جديد مع العميل'
    when 'material' then 'تابع المخزن / اطلب عرض سعر للخامة'
    when 'approval' then 'تابع الموافقة المطلوبة'
    when 'contractor' then 'صعّد للمقاول'
    when 'manpower' then 'أعد توزيع الفنيين'
    when 'quotation' then 'تابع عرض السعر'
    when 'dependency' then 'تابع CM / DLP المرتبط'
    when 'wrong_class' then 'أعد التصنيف'
    else 'راجع الملاحظة' end;
  insert into sla_breaches(created_by, ref_type, ref_id, reason, note, route)
  values (auth.uid(), p_type, p_id, p_reason, nullif(btrim(coalesce(p_note, '')), ''), v_route);
  return v_route;
end;
$$ language plpgsql security definer set search_path = public;

-- المتأخر دلوقتي + آخر سبب متسجّل
create or replace function breach_list() returns jsonb as $$
declare r jsonb;
begin
  perform _staff_gate();
  with late as (
    select 'cm' as t, id, 'CM — ' || coalesce(building, '') || ' — ' || left(problem, 40) as label, due_at as due from cm_requests
      where status <> 'closed' and due_at is not null and due_at < now()
    union all select 'case', id, upper(kind) || '-' || case_no || ' — ' || coalesce(building, '') || ' — ' || left(description, 40), next_date::timestamptz
      from fm_cases where status not in ('done','verified','closed') and next_date is not null and next_date < cairo_today()
    union all select 'pay', id, 'دفع #' || ref_no || ' — ' || left(description, 40),
      stage_since + (case stage when 'not_submitted' then 4 when 'pr' then 10 when 'po_draft' then 5 when 'po_confirmed' then 7 when 'invoiced' then 4 else 14 end || ' days')::interval
      from pay_requests where stage <> 'paid' and stage_since + (case stage when 'not_submitted' then 4 when 'pr' then 10 when 'po_draft' then 5 when 'po_confirmed' then 7 when 'invoiced' then 4 else 14 end || ' days')::interval < now()
    union all select 'quote', id, 'عرض #' || q_no || ' — ' || left(description, 40), stage_since + interval '7 days'
      from quotations where stage not in ('paid','cancelled') and stage_since + interval '7 days' < now()
  )
  select jsonb_build_object(
    'items', coalesce((select jsonb_agg(jsonb_build_object('type', l.t, 'id', l.id, 'label', l.label, 'due', l.due,
        'reason', b.reason, 'route', b.route, 'note', b.note) order by l.due) from late l
        left join lateral (select * from sla_breaches s where s.ref_type = l.t and s.ref_id = l.id order by s.created_at desc limit 1) b on true), '[]'::jsonb),
    'by_reason', coalesce((select jsonb_agg(jsonb_build_object('reason', reason, 'n', n) order by n desc)
        from (select reason, count(*) n from sla_breaches group by reason) x), '[]'::jsonb)
  ) into r;
  return r;
end;
$$ language plpgsql stable security definer set search_path = public;

-- 3) صندوق الاستثناءات — بيانات ناقصة بتعطّل الدورة
create or replace function exceptions() returns jsonb as $$
declare r jsonb;
begin
  perform _staff_gate();
  with ex as (
    select 'شغلانة CM من غير مسؤول' as kind, 'maintenance' as to_path, id::text as rid, building || ' — ' || left(problem, 40) as label from cm_requests where status <> 'closed' and responsible is null
    union all select 'شغلانة CM من غير أولوية', 'maintenance', id::text, building || ' — ' || left(problem, 40) from cm_requests where status <> 'closed' and priority is null
    union all select 'حالة مفتوحة من غير مسؤول', 'cases', id::text, upper(kind) || '-' || case_no || ' — ' || left(description, 40) from fm_cases where status not in ('done','verified','closed') and owner is null
    union all select 'حالة مفتوحة من غير خطوة تالية', 'cases', id::text, upper(kind) || '-' || case_no || ' — ' || left(description, 40) from fm_cases where status not in ('done','verified','closed') and nullif(btrim(coalesce(next_action, '')), '') is null
    union all select 'حالة من غير مبنى', 'cases', id::text, upper(kind) || '-' || case_no || ' — ' || left(description, 40) from fm_cases where status not in ('done','verified','closed') and nullif(btrim(coalesce(building, '')), '') is null
    union all select 'دفع من غير طرف / مقاول', 'payments', id::text, '#' || ref_no || ' — ' || left(description, 40) from pay_requests where stage <> 'paid' and nullif(btrim(coalesce(party, '')), '') is null and contractor_id is null
    union all select 'دفع في مرحلة PR من غير رقم PR', 'payments', id::text, '#' || ref_no || ' — ' || left(description, 40) from pay_requests where stage in ('pr','po_draft','po_confirmed','invoiced','submitted') and nullif(btrim(coalesce(pr_number, '')), '') is null
    union all select 'دفع من غير رقم PO مؤكد', 'payments', id::text, '#' || ref_no || ' — ' || left(description, 40) from pay_requests where stage in ('po_confirmed','invoiced','submitted') and nullif(btrim(coalesce(po_number, '')), '') is null
    union all select 'دفع مفوتر من غير رقم فاتورة', 'payments', id::text, '#' || ref_no || ' — ' || left(description, 40) from pay_requests where stage in ('invoiced','submitted') and nullif(btrim(coalesce(invoice_number, '')), '') is null
    union all select 'عرض سعر من غير مقاول', 'payments', id::text, '#' || q_no || ' — ' || left(description, 40) from quotations where stage not in ('paid','cancelled') and contractor_id is null
    union all select 'عرض سعر من غير تكلفة', 'payments', id::text, '#' || q_no || ' — ' || left(description, 40) from quotations where stage not in ('request','paid','cancelled') and contractor_cost_before = 0
    union all select 'بند تراكر من غير مهندس', 'payments', id::text, '#' || t_no || ' — ' || left(title, 40) from tracker_items where status not in ('done','closed') and engineer is null
  )
  select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'to', to_path, 'n', n, 'rows', rows) order by n desc), '[]'::jsonb) into r
  from (select kind, min(to_path) to_path, count(*) n,
          (select jsonb_agg(jsonb_build_object('id', e2.rid, 'label', e2.label)) from (select * from ex e3 where e3.kind = ex.kind limit 15) e2) rows
        from ex group by kind) ex;
  return r;
end;
$$ language plpgsql stable security definer set search_path = public;

-- 4) دفتر الخامات — تكلفة الخامات لكل مبنى من الشغلانات المقفولة
create or replace function material_ledger() returns jsonb as $$
begin
  perform _staff_gate();
  return jsonb_build_object(
    'by_building', coalesce((select jsonb_agg(jsonb_build_object('building', b, 'closures', n, 'before', cb, 'after', ca) order by ca desc)
      from (select coalesce(nullif(building, ''), '—') b, count(*) n, sum(material_cost_before) cb, sum(material_cost_after) ca
            from cm_requests where status = 'closed' and solved_by = 'material' and material_cost_before is not null group by 1) x), '[]'::jsonb),
    'total_before', coalesce((select sum(material_cost_before) from cm_requests where status = 'closed' and solved_by = 'material'), 0),
    'total_after', coalesce((select sum(material_cost_after) from cm_requests where status = 'closed' and solved_by = 'material'), 0),
    'manpower_closures', (select count(*) from cm_requests where status = 'closed' and solved_by = 'manpower'),
    'material_closures', (select count(*) from cm_requests where status = 'closed' and solved_by = 'material'));
end;
$$ language plpgsql stable security definer set search_path = public;

-- 5) Pipeline — أين يقف الشغل وأين يعلق
create or replace function pipeline() returns jsonb as $$
declare r jsonb := '[]'::jsonb; k text; lbl text; stg jsonb;
begin
  perform _staff_gate();
  -- الحالات (تسريب / SR / PQA / DLP)
  foreach k in array array['leak','sr','pqa','dlp'] loop
    lbl := case k when 'leak' then 'تعويضات التسريبات' when 'sr' then 'طلبات الخدمة' when 'pqa' then 'PQA' else 'DLP' end;
    select jsonb_agg(jsonb_build_object('key', s, 'count', coalesce(c.n, 0), 'stuck', coalesce(c.stuck, 0), 'avg_wait', c.avg_wait) order by o) into stg
    from unnest(array['not_started','in_progress','case_study','pending_customer','pending_approval','pending_cm','approved_cm','pending_sub','needs_confirm','done','verified','closed'])
      with ordinality as t(s, o)
    left join (select status, count(*) n, count(*) filter (where last_movement_at < now() - interval '14 days') stuck,
                 round(avg(extract(epoch from now() - last_movement_at) / 86400)::numeric, 1) avg_wait
               from fm_cases where kind = k group by status) c on c.status = t.s;
    r := r || jsonb_build_object('key', k, 'title', lbl, 'stages', stg, 'total', (select count(*) from fm_cases where kind = k));
  end loop;
  -- المدفوعات
  select jsonb_agg(jsonb_build_object('key', s, 'count', coalesce(c.n, 0), 'stuck', coalesce(c.stuck, 0), 'avg_wait', c.avg_wait) order by o) into stg
  from unnest(array['not_submitted','pr','po_draft','po_confirmed','invoiced','submitted','paid']) with ordinality as t(s, o)
  left join (select stage, count(*) n,
      count(*) filter (where stage <> 'paid' and stage_since + (case stage when 'not_submitted' then 4 when 'pr' then 10 when 'po_draft' then 5 when 'po_confirmed' then 7 when 'invoiced' then 4 else 14 end || ' days')::interval < now()) stuck,
      round(avg(extract(epoch from now() - stage_since) / 86400)::numeric, 1) avg_wait from pay_requests group by stage) c on c.stage = t.s;
  r := r || jsonb_build_object('key', 'pay', 'title', 'طلبات الدفع', 'stages', stg, 'total', (select count(*) from pay_requests));
  -- عروض الأسعار
  select jsonb_agg(jsonb_build_object('key', s, 'count', coalesce(c.n, 0), 'stuck', coalesce(c.stuck, 0), 'avg_wait', c.avg_wait) order by o) into stg
  from unnest(array['request','quoted','approved','pr','po_draft','po_confirmed','executing','invoiced','paid']) with ordinality as t(s, o)
  left join (select stage, count(*) n, count(*) filter (where stage <> 'paid' and stage_since < now() - interval '7 days') stuck,
      round(avg(extract(epoch from now() - stage_since) / 86400)::numeric, 1) avg_wait from quotations where stage <> 'cancelled' group by stage) c on c.stage = t.s;
  r := r || jsonb_build_object('key', 'quote', 'title', 'عروض الأسعار', 'stages', stg, 'total', (select count(*) from quotations where stage <> 'cancelled'));
  -- الصيانة التصحيحية CM
  r := r || jsonb_build_object('key', 'cm', 'title', 'صيانة تصحيحية (CM)', 'total', (select count(*) from cm_requests),
    'stages', jsonb_build_array(
      jsonb_build_object('key', 'open', 'count', (select count(*) from cm_requests where status = 'open'),
        'stuck', (select count(*) from cm_requests where status = 'open' and due_at < now()), 'avg_wait', (select round(avg(extract(epoch from now() - created_at) / 86400)::numeric, 1) from cm_requests where status = 'open')),
      jsonb_build_object('key', 'in_progress', 'count', (select count(*) from cm_requests where status = 'in_progress'),
        'stuck', (select count(*) from cm_requests where status = 'in_progress' and due_at < now()), 'avg_wait', (select round(avg(extract(epoch from now() - created_at) / 86400)::numeric, 1) from cm_requests where status = 'in_progress')),
      jsonb_build_object('key', 'closed', 'count', (select count(*) from cm_requests where status = 'closed'), 'stuck', 0, 'avg_wait', null)));
  return r;
end;
$$ language plpgsql stable security definer set search_path = public;

-- 6) مراجعة SR / الحالات
alter table fm_cases add column if not exists review_status text check (review_status in ('keep','escalate','close_candidate','needs_info','wrong_category'));
alter table fm_cases add column if not exists reviewed_at timestamptz;
alter table fm_cases add column if not exists reviewed_by uuid references profiles(id) on delete set null;

create or replace function case_review(p_id uuid, p_decision text, p_note text default null) returns void as $$
begin
  if not ppm_can_work() then raise exception 'غير مصرح'; end if;
  if p_decision not in ('keep','escalate','close_candidate','needs_info','wrong_category') then raise exception 'قرار مراجعة غير صالح'; end if;
  update fm_cases set review_status = p_decision, reviewed_at = now(), reviewed_by = auth.uid() where id = p_id;
  if not found then raise exception 'الحالة غير موجودة'; end if;
  insert into fm_case_events (case_id, created_by, status, note)
  select id, auth.uid(), status, 'مراجعة: ' || case p_decision when 'keep' then 'استمرار' when 'escalate' then 'تصعيد' when 'close_candidate' then 'مرشحة للقفل'
      when 'needs_info' then 'محتاجة معلومات' else 'تصنيف غلط' end || coalesce(' — ' || nullif(btrim(p_note), ''), '')
  from fm_cases where id = p_id;
end;
$$ language plpgsql security definer set search_path = public;

-- الحالات المفتوحة اللي مراجعتها قديمة أو ما اتراجعتش (أقدم الأول)
create or replace function review_queue(p_kind text default null) returns jsonb as $$
begin
  perform _staff_gate();
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'case_no', case_no, 'building', building, 'unit', unit,
      'description', left(description, 120), 'status', status, 'age_days', extract(day from now() - created_at)::int,
      'waiting_days', extract(day from now() - last_movement_at)::int, 'next_action', next_action, 'awaiting', awaiting,
      'review_status', review_status, 'reviewed_at', reviewed_at) order by coalesce(reviewed_at, '2000-01-01'), created_at)
    from (select * from fm_cases where status not in ('done','verified','closed') and (p_kind is null or kind = p_kind)
          and (reviewed_at is null or reviewed_at < now() - interval '7 days') order by coalesce(reviewed_at, '2000-01-01'), created_at limit 60) x), '[]'::jsonb);
end;
$$ language plpgsql stable security definer set search_path = public;

-- آخر التعديلات على جدول (للشاشة)
create or replace function recent_changes(p_table text) returns jsonb as $$
begin
  perform _staff_gate();
  if p_table not in ('cm_requests','fm_cases','pay_requests','quotations','tracker_items','work_orders') then raise exception 'جدول غير مسموح'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('at', a.created_at, 'action', a.action, 'row_id', a.row_id,
      'by', coalesce(p.full_name, '—'), 'old', a.old_values, 'new', a.new_values) order by a.id desc)
    from (select * from audit_log where table_name = p_table order by id desc limit 50) a
    left join profiles p on p.id = a.changed_by), '[]'::jsonb);
end;
$$ language plpgsql stable security definer set search_path = public;
