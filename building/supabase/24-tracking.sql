-- Building: عروض الأسعار + التراكر + المهام + سجل المتابعة + رسائل المتابعة. شغّله بعد 23-command-center.sql. آمن لو اتشغل أكتر من مرة.

-- عروض الأسعار (دورة كاملة)
create table if not exists quotations (
  id uuid primary key default gen_random_uuid(),
  q_no bigint generated always as identity,
  created_at timestamptz not null default now(),
  created_by uuid references profiles(id) on delete set null,
  phase text, building text, unit text, location text,
  description text not null,
  category text, cost_center text,
  engineer uuid references profiles(id) on delete set null,
  contractor_id uuid references contractors(id) on delete set null,
  stage text not null default 'request' check (stage in ('request','quoted','approved','pr','po_draft','po_confirmed','executing','invoiced','paid','cancelled')),
  stage_since timestamptz not null default now(),
  request_date date default cairo_today(), quotation_date date, approval_date date,
  pr_number text, draft_po_number text, confirmed_po_number text, confirmed_po_date date,
  execution_status text, contractor_invoice_number text, opm_invoice_reference text,
  contractor_cost_before numeric not null default 0 check (contractor_cost_before >= 0),
  contractor_cost_after numeric generated always as (round(contractor_cost_before * 1.14, 2)) stored,
  revenue_pct numeric not null default 0,
  opm_price_before numeric generated always as (round(contractor_cost_before * (1 + revenue_pct / 100), 2)) stored,
  opm_price_after numeric generated always as (round(contractor_cost_before * (1 + revenue_pct / 100) * 1.14, 2)) stored,
  notes text
);
create or replace function quote_stage_touch() returns trigger as $$
begin
  if tg_op = 'UPDATE' and new.stage is distinct from old.stage then new.stage_since := now(); end if;
  return new;
end;
$$ language plpgsql;
drop trigger if exists quote_stage_touch on quotations;
create trigger quote_stage_touch before update on quotations for each row execute function quote_stage_touch();

-- التراكر (تعديلات / تعويضات / CHO / مالية)
create table if not exists tracker_items (
  id uuid primary key default gen_random_uuid(),
  t_no bigint generated always as identity,
  created_at timestamptz not null default now(),
  created_by uuid references profiles(id) on delete set null,
  category text not null check (category in ('modification','compensation','cho','finance')),
  building text, unit text,
  title text not null, description text,
  engineer uuid references profiles(id) on delete set null,
  status text not null default 'open' check (status in ('open','in_progress','waiting','done','closed')),
  work_status text,
  amount_before numeric check (amount_before >= 0),
  amount_after numeric generated always as (round(coalesce(amount_before, 0) * 1.14, 2)) stored,
  po_number text, pr_number text, invoice_number text,
  submitted boolean not null default false, paid boolean not null default false,
  po_last_email_at date, po_reminder_days int not null default 7,
  notes text
);

-- المهام
create table if not exists todos (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by uuid references profiles(id) on delete set null,
  title text not null, note text,
  owner uuid references profiles(id) on delete set null,
  due_date date,
  status text not null default 'open' check (status in ('open','done')),
  done_at timestamptz,
  ref_type text, ref_label text
);

-- سجل المتابعة (مرتبط بأي سجل)
create table if not exists followups (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by uuid references profiles(id) on delete set null,
  ref_type text not null check (ref_type in ('quote','tracker','pay','case')),
  ref_id uuid not null,
  ref_label text,
  action text not null,
  note text
);
create index if not exists idx_followups_ref on followups(ref_type, ref_id, created_at desc);

-- طابور رسائل المتابعة (جاهزة للنسخ، مبتتبعتش لوحدها)
create table if not exists notif_queue (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  ref_type text not null, ref_id uuid not null, ref_label text,
  message text not null,
  status text not null default 'queued' check (status in ('queued','copied','sent','dismissed')),
  channel text,
  handled_by uuid references profiles(id) on delete set null,
  handled_at timestamptz
);
create index if not exists idx_notif_status on notif_queue(status, created_at desc);

alter table quotations enable row level security;
alter table tracker_items enable row level security;
alter table todos enable row level security;
alter table followups enable row level security;
alter table notif_queue enable row level security;

do $$
declare t text;
begin
  foreach t in array array['quotations','tracker_items','todos','followups','notif_queue'] loop
    execute format('drop policy if exists %I on %I', t || '_read', t);
    execute format('create policy %I on %I for select to authenticated using (ppm_is_active())', t || '_read', t);
  end loop;
end $$;

drop policy if exists quotations_ins on quotations;
create policy quotations_ins on quotations for insert to authenticated with check (ppm_can_work() and created_by = auth.uid());
drop policy if exists quotations_upd on quotations;
create policy quotations_upd on quotations for update to authenticated using (ppm_can_work()) with check (ppm_can_work());
drop policy if exists quotations_del on quotations;
create policy quotations_del on quotations for delete to authenticated using (is_admin());

drop policy if exists tracker_ins on tracker_items;
create policy tracker_ins on tracker_items for insert to authenticated with check (ppm_can_work() and created_by = auth.uid());
drop policy if exists tracker_upd on tracker_items;
create policy tracker_upd on tracker_items for update to authenticated using (ppm_can_work()) with check (ppm_can_work());
drop policy if exists tracker_del on tracker_items;
create policy tracker_del on tracker_items for delete to authenticated using (is_admin());

drop policy if exists todos_ins on todos;
create policy todos_ins on todos for insert to authenticated with check (ppm_can_work() and created_by = auth.uid());
drop policy if exists todos_upd on todos;
create policy todos_upd on todos for update to authenticated using (ppm_can_work()) with check (ppm_can_work());
drop policy if exists todos_del on todos;
create policy todos_del on todos for delete to authenticated using (is_admin() or created_by = auth.uid());

drop policy if exists followups_ins on followups;
create policy followups_ins on followups for insert to authenticated with check (ppm_can_work() and created_by = auth.uid());
drop policy if exists followups_del on followups;
create policy followups_del on followups for delete to authenticated using (is_admin());

drop policy if exists notif_upd on notif_queue;
create policy notif_upd on notif_queue for update to authenticated using (ppm_can_work()) with check (ppm_can_work());

grant select, insert, update, delete on quotations, tracker_items, todos to authenticated;
grant select, insert, delete on followups to authenticated;
grant select, update on notif_queue to authenticated;

-- توليد رسائل المتابعة: حالات واقفة/ميعادها جه، مدفوعات متأخرة، عروض أسعار واقفة. مبتكررش رسالة لسه في الطابور.
create or replace function gen_chase_queue() returns int as $$
declare n int := 0; k int;
begin
  if not ppm_can_work() then raise exception 'غير مصرح'; end if;

  insert into notif_queue(ref_type, ref_id, ref_label, message)
  select 'case', f.id, upper(f.kind) || '-' || f.case_no,
    'تذكير بخصوص ' || upper(f.kind) || '-' || f.case_no || coalesce(' — مبنى ' || f.building, '') || coalesce(' — وحدة ' || f.unit, '')
      || ' — ' || left(f.description, 80)
      || ' — بقاله ' || greatest(0, floor(extract(epoch from now() - f.last_movement_at) / 86400))::int || ' يوم من غير حركة'
      || coalesce(' — المطلوب: ' || f.next_action, '') || coalesce(' — مستنيين: ' || f.awaiting, '')
  from fm_cases f
  where f.status not in ('done','verified','closed')
    and (f.last_movement_at < now() - interval '7 days' or (f.next_date is not null and f.next_date <= cairo_today()))
    and not exists (select 1 from notif_queue q where q.ref_id = f.id and q.status in ('queued','copied'));
  get diagnostics k = row_count; n := n + k;

  insert into notif_queue(ref_type, ref_id, ref_label, message)
  select 'pay', p.id, 'دفع #' || p.ref_no,
    'تذكير بخصوص دفع #' || p.ref_no || ' — ' || left(p.description, 80) || ' — واقف في مرحلة ' || p.stage
      || ' من ' || floor(extract(epoch from now() - p.stage_since) / 86400)::int || ' يوم'
  from pay_requests p
  where p.stage <> 'paid' and p.stage_since + (case p.stage when 'not_submitted' then 4 when 'pr' then 10 when 'po_draft' then 5
      when 'po_confirmed' then 7 when 'invoiced' then 4 else 14 end || ' days')::interval < now()
    and not exists (select 1 from notif_queue q where q.ref_id = p.id and q.status in ('queued','copied'));
  get diagnostics k = row_count; n := n + k;

  insert into notif_queue(ref_type, ref_id, ref_label, message)
  select 'quote', qt.id, 'عرض #' || qt.q_no,
    'تذكير بخصوص عرض السعر #' || qt.q_no || ' — ' || left(qt.description, 80) || ' — واقف في مرحلة ' || qt.stage
      || ' من ' || floor(extract(epoch from now() - qt.stage_since) / 86400)::int || ' يوم'
  from quotations qt
  where qt.stage not in ('paid','cancelled') and qt.stage_since < now() - interval '7 days'
    and not exists (select 1 from notif_queue q where q.ref_id = qt.id and q.status in ('queued','copied'));
  get diagnostics k = row_count; n := n + k;
  return n;
end;
$$ language plpgsql security definer set search_path = public;
revoke execute on function gen_chase_queue() from anon, public;
grant execute on function gen_chase_queue() to authenticated;
