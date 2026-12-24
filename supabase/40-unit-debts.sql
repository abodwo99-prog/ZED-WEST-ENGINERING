-- 40: مديونيات الوحدات — حظر الطلبات الجديدة على الوحدة اللي عليها فلوس إلا بموافقة الأدمن
-- (من غير بيانات: الأرقام بتتحمل من ملف منفصل 40b)

create table if not exists unit_debts (
  id uuid primary key default gen_random_uuid(),
  unit_number text not null,
  case_number text not null,
  problem_code text not null,
  amount numeric(12,2) not null check (amount >= 0),
  requested_on date,
  resolved_at timestamptz,
  resolved_by uuid,
  created_at timestamptz not null default now()
);
create unique index if not exists unit_debts_uq on unit_debts (case_number, lower(btrim(problem_code)), amount);
create index if not exists unit_debts_unit_idx on unit_debts (upper(btrim(unit_number))) where resolved_at is null;
alter table unit_debts enable row level security;
drop policy if exists unit_debts_select on unit_debts;
create policy unit_debts_select on unit_debts for select using (is_office_role());

alter table orders add column if not exists debt_note text;
alter table orders add column if not exists debt_total numeric(12,2);
alter table orders add column if not exists debt_contractor_id uuid;
alter table orders add column if not exists debt_decision_note text;

alter table orders drop constraint if exists orders_stage_check;
alter table orders add constraint orders_stage_check check (stage = any (array['new','assigned','working_diagnosis','working_client','collecting_cost','compensation_approval','ready','execution','verifying','closed','cancelled','leakage_approval','leakage','cancel_approval','debt_approval']));

-- مديونيات وحدة (بنود) — لموظفي المكتب بس
create or replace function unit_debts_for(p_unit text)
returns table(id uuid, case_number text, problem_code text, amount numeric, requested_on date) as $$
  select d.id, d.case_number, d.problem_code, d.amount, d.requested_on
  from unit_debts d
  where is_office_role() and d.resolved_at is null
    and upper(btrim(d.unit_number)) = upper(btrim(coalesce(p_unit, '')))
  order by d.requested_on nulls first, d.case_number;
$$ language sql stable security definer set search_path = public;
grant execute on function unit_debts_for(text) to authenticated;

-- الطلب الجديد على وحدة عليها مديونية: بيتسجل موقوف مستني موافقة الأدمن (لازم شرح)
create or replace function trg_orders_debt_hold() returns trigger as $$
declare v_total numeric;
begin
  select sum(amount) into v_total from unit_debts
  where resolved_at is null and upper(btrim(unit_number)) = upper(btrim(coalesce(new.unit_number, '')));
  if coalesce(v_total, 0) > 0 then
    if nullif(btrim(coalesce(new.debt_note, '')), '') is null then
      raise exception 'الوحدة دي عليها مديونية % ج — اكتب شرح للطلب وابعته لموافقة الأدمن', v_total;
    end if;
    new.debt_total := v_total;
    new.debt_contractor_id := new.contractor_id;
    new.contractor_id := null;
    new.stage := 'debt_approval';
    new.status := 'new';
  else
    new.debt_note := null; new.debt_total := null; new.debt_contractor_id := null;
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public;
drop trigger if exists orders_zdebt_hold on orders;
create trigger orders_zdebt_hold before insert on orders for each row execute function trg_orders_debt_hold();

create or replace function trg_orders_debt_notify() returns trigger as $$
begin
  if new.stage = 'debt_approval' then
    perform notify_stage_users(array['admin'], null,
      '💰 طلب ' || new.order_ref || ' موقوف — الوحدة ' || new.unit_number || ' عليها مديونية ' || new.debt_total || ' ج — محتاج موافقتك', new.id);
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public;
drop trigger if exists orders_debt_notify on orders;
create trigger orders_debt_notify after insert on orders for each row execute function trg_orders_debt_notify();

-- قرار الأدمن: موافقة (الطلب يكمل) أو رفض (يتقفل) بملاحظة
create or replace function debt_decide(p_order uuid, p_approve boolean, p_note text default null) returns void as $$
declare o orders;
begin
  if current_role_name()::text is distinct from 'admin' then raise exception 'القرار ده من صلاحية الأدمن بس'; end if;
  select * into o from orders where id = p_order for update;
  if o.id is null then raise exception 'الطلب مش موجود'; end if;
  if o.stage <> 'debt_approval' then raise exception 'الطلب مش مستني موافقة مديونية'; end if;
  if p_approve then
    update orders set debt_decision_note = nullif(btrim(coalesce(p_note, '')), ''),
      contractor_id = o.debt_contractor_id,
      stage = case when o.debt_contractor_id is not null then 'assigned' else 'new' end
    where id = o.id;
  else
    if nullif(btrim(coalesce(p_note, '')), '') is null then raise exception 'اكتب سبب الرفض'; end if;
    update orders set debt_decision_note = btrim(p_note), stage = 'cancelled',
      cancel_reason = 'رفض الأدمن (مديونية): ' || btrim(p_note) where id = o.id;
  end if;
  insert into audit_log (order_id, actor_id, action, details)
  values (o.id, auth.uid(), 'stage_action', jsonb_build_object('action', case when p_approve then 'debt_approved' else 'debt_rejected' end, 'note', p_note));
end;
$$ language plpgsql security definer set search_path = public;
grant execute on function debt_decide(uuid, boolean, text) to authenticated;

-- تسجيل سداد بند (بالـ Case number)
create or replace function debt_mark_paid(p_case text) returns integer as $$
declare n integer;
begin
  if current_role_name()::text not in ('admin', 'fm_admin') then raise exception 'تسجيل السداد من صلاحية Admin / FM Admin'; end if;
  update unit_debts set resolved_at = now(), resolved_by = auth.uid()
  where case_number = btrim(p_case) and resolved_at is null;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'مفيش بند مفتوح بالرقم ده'; end if;
  return n;
end;
$$ language plpgsql security definer set search_path = public;
grant execute on function debt_mark_paid(text) to authenticated;
