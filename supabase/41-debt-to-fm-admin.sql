-- 41: الطلب على وحدة مديونة يروح FM Admin يحصّل الأول — ولو العميل مدفعش FM Admin هو اللي يطلب موافقة المدير
alter table orders drop constraint if exists orders_stage_check;
alter table orders add constraint orders_stage_check check (stage = any (array['new','assigned','working_diagnosis','working_client','collecting_cost','compensation_approval','ready','execution','verifying','closed','cancelled','leakage_approval','leakage','cancel_approval','debt_approval','debt_collection']));

-- الطلب الجديد على وحدة مديونة: بيتسجل في تحصيل المديونية عند FM Admin (من غير شرح من الـ Dispatcher)
create or replace function trg_orders_debt_hold() returns trigger as $$
declare v_total numeric;
begin
  select sum(amount) into v_total from unit_debts
  where resolved_at is null and upper(btrim(unit_number)) = upper(btrim(coalesce(new.unit_number, '')));
  if coalesce(v_total, 0) > 0 then
    new.debt_total := v_total;
    new.debt_contractor_id := new.contractor_id;
    new.contractor_id := null;
    new.stage := 'debt_collection';
    new.status := 'new';
  else
    new.debt_note := null; new.debt_total := null; new.debt_contractor_id := null;
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public;

create or replace function trg_orders_debt_notify() returns trigger as $$
begin
  if new.stage = 'debt_collection' then
    perform notify_stage_users(array['fm_admin'], null,
      '💰 طلب ' || new.order_ref || ' — الوحدة ' || new.unit_number || ' عليها مديونية ' || new.debt_total || ' ج — حصّلها أو اطلب موافقة المدير', new.id);
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public;

-- FM Admin: العميل دفع → بنقفل بنود الوحدة والطلب يكمل
create or replace function debt_collected(p_order uuid) returns void as $$
declare o orders;
begin
  if current_role_name()::text not in ('admin', 'fm_admin') then raise exception 'تحصيل المديونية من صلاحية FM Admin'; end if;
  select * into o from orders where id = p_order for update;
  if o.id is null then raise exception 'الطلب مش موجود'; end if;
  if o.stage <> 'debt_collection' then raise exception 'الطلب مش في مرحلة تحصيل المديونية'; end if;
  update unit_debts set resolved_at = now(), resolved_by = auth.uid()
  where resolved_at is null and upper(btrim(unit_number)) = upper(btrim(o.unit_number));
  update orders set contractor_id = o.debt_contractor_id,
    stage = case when o.debt_contractor_id is not null then 'assigned' else 'new' end
  where id = o.id;
  insert into audit_log (order_id, actor_id, action, details)
  values (o.id, auth.uid(), 'stage_action', jsonb_build_object('action', 'debt_collected', 'amount', o.debt_total));
end;
$$ language plpgsql security definer set search_path = public;
grant execute on function debt_collected(uuid) to authenticated;

-- FM Admin: العميل مدفعش → يكتب شرح ويبعت للمدير يوافق يكمل الطلب أو لا
create or replace function debt_request_approval(p_order uuid, p_note text) returns void as $$
declare o orders;
begin
  if current_role_name()::text not in ('admin', 'fm_admin') then raise exception 'طلب الموافقة من صلاحية FM Admin'; end if;
  if nullif(btrim(coalesce(p_note, '')), '') is null then raise exception 'اكتب شرح الطلب للمدير'; end if;
  select * into o from orders where id = p_order for update;
  if o.id is null then raise exception 'الطلب مش موجود'; end if;
  if o.stage <> 'debt_collection' then raise exception 'الطلب مش في مرحلة تحصيل المديونية'; end if;
  update orders set debt_note = btrim(p_note), stage = 'debt_approval' where id = o.id;
  perform notify_stage_users(array['admin'], null,
    '💰 طلب ' || o.order_ref || ' — الوحدة ' || o.unit_number || ' عليها مديونية ' || o.debt_total || ' ج والعميل مدفعش — محتاج موافقتك', o.id);
  insert into audit_log (order_id, actor_id, action, details)
  values (o.id, auth.uid(), 'stage_action', jsonb_build_object('action', 'debt_approval_requested', 'note', p_note));
end;
$$ language plpgsql security definer set search_path = public;
grant execute on function debt_request_approval(uuid, text) to authenticated;
