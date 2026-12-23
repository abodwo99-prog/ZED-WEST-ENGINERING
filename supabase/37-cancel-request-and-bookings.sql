-- 37: (1) طلب إلغاء من Provider Dispatcher في مرحلة إسناد للمقاول → موافقة FM Dispatcher
--     (2) حجز العمال بالتاريخ: العامل مايتاخدش لطلب تاني في نفس اليوم
alter table orders add column if not exists cancel_request_reason text;
alter table orders add column if not exists cancel_requested_at timestamptz;
alter table orders add column if not exists inspection_day date;
alter table orders drop constraint if exists orders_stage_check;
alter table orders add constraint orders_stage_check check (stage = any (array['new','assigned','working_diagnosis','working_client','collecting_cost','compensation_approval','ready','execution','verifying','closed','cancelled','leakage_approval','leakage','cancel_approval']));

-- ---------------- إلغاء بموافقة
create or replace function cancel_request(p_order_id uuid, p_reason text) returns void as $$
declare o orders; r text := current_role_name()::text; v text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  select * into o from orders where id = p_order_id for update;
  if o.id is null then raise exception 'الطلب مش موجود'; end if;
  if r is null or r not in ('admin', 'provider_dispatcher') then raise exception 'طلب الإلغاء من Provider Dispatcher'; end if;
  if r = 'provider_dispatcher' and o.contractor_id is distinct from my_provider_contractor() then raise exception 'الطلب ده مش بتاع مقاولك'; end if;
  if o.stage <> 'assigned' then raise exception 'طلب الإلغاء من مرحلة إسناد للمقاول بس'; end if;
  if v is null then raise exception 'اكتب شرح سبب الإلغاء'; end if;
  update orders set cancel_request_reason = v, cancel_requested_at = now(), stage = 'cancel_approval' where id = o.id;
  insert into audit_log (order_id, actor_id, action, details)
  values (o.id, auth.uid(), 'stage_action', jsonb_build_object('action', 'cancel_request', 'from', o.stage, 'note', v));
end;
$$ language plpgsql security definer set search_path = public;
grant execute on function cancel_request(uuid, text) to authenticated;

create or replace function cancel_decide(p_order_id uuid, p_approve boolean, p_note text default null) returns void as $$
declare o orders; r text := current_role_name()::text; v text := nullif(btrim(coalesce(p_note, '')), '');
begin
  select * into o from orders where id = p_order_id for update;
  if o.id is null then raise exception 'الطلب مش موجود'; end if;
  if r is null or r not in ('admin', 'fm_dispatcher') then raise exception 'الموافقة على الإلغاء لـ FM Dispatcher'; end if;
  if o.stage <> 'cancel_approval' then raise exception 'الطلب مش مستني موافقة إلغاء'; end if;
  if p_approve then
    update orders set cancel_reason = coalesce(o.cancel_request_reason, 'إلغاء بموافقة FM Dispatcher'), stage = 'cancelled' where id = o.id;
  else
    if v is null then raise exception 'اكتب سبب رفض الإلغاء'; end if;
    update orders set review_note = 'رفض الإلغاء: ' || v, stage = 'assigned' where id = o.id;
  end if;
  insert into audit_log (order_id, actor_id, action, details)
  values (o.id, auth.uid(), 'stage_action', jsonb_build_object('action', case when p_approve then 'cancel_approved' else 'cancel_rejected' end, 'from', o.stage, 'note', v));
end;
$$ language plpgsql security definer set search_path = public;
grant execute on function cancel_decide(uuid, boolean, text) to authenticated;

-- ---------------- حجز العمال بالتاريخ
create table if not exists worker_bookings (
  id uuid primary key default gen_random_uuid(),
  worker_id uuid not null references workers(id) on delete cascade,
  order_id uuid not null references orders(id) on delete cascade,
  day date not null,
  kind text not null check (kind in ('inspection', 'execution')),
  created_at timestamptz not null default now(),
  unique (worker_id, order_id, day, kind)
);
create index if not exists worker_bookings_day_idx on worker_bookings (day, worker_id);
alter table worker_bookings enable row level security;
drop policy if exists worker_bookings_select on worker_bookings;
create policy worker_bookings_select on worker_bookings for select to authenticated
  using (is_office_role() or exists (select 1 from workers w where w.id = worker_id and w.contractor_id = my_provider_contractor()));

-- بيحجز العمال لطلب في يوم (بيرفض لو عامل محجوز لطلب تاني نفس اليوم)
create or replace function book_workers(p_order uuid, p_workers uuid[], p_day date, p_kind text) returns void as $$
declare o orders; r text := current_role_name()::text; v_conf text; v_day date := coalesce(p_day, current_date);
begin
  select * into o from orders where id = p_order;
  if o.id is null then raise exception 'الطلب مش موجود'; end if;
  if r is null or r not in ('admin', 'provider_admin', 'provider_dispatcher') then raise exception 'الحجز من صلاحية Provider'; end if;
  if r <> 'admin' and o.contractor_id is distinct from my_provider_contractor() then raise exception 'الطلب ده مش بتاع مقاولك'; end if;
  if v_day < current_date then raise exception 'ماينفعش الحجز في تاريخ فات'; end if;
  select string_agg(w.name || ' (طلب ' || x.order_ref || ')', '، ') into v_conf
  from worker_bookings b join workers w on w.id = b.worker_id join orders x on x.id = b.order_id
  where b.worker_id = any(coalesce(p_workers, '{}')) and b.day = v_day and b.order_id <> p_order;
  if v_conf is not null then raise exception 'عمال محجوزين يوم % على طلبات تانية: %', v_day, v_conf; end if;
  delete from worker_bookings where order_id = p_order and kind = p_kind and day >= current_date;
  insert into worker_bookings (worker_id, order_id, day, kind)
  select unnest(coalesce(p_workers, '{}')), p_order, v_day, p_kind on conflict do nothing;
end;
$$ language plpgsql security definer set search_path = public;
grant execute on function book_workers(uuid, uuid[], date, text) to authenticated;

-- مين محجوز في يوم (للمقاول بتاعي أو الكل للأدمن)
create or replace function workers_booked_on(p_day date) returns table(worker_id uuid, order_id uuid, order_ref text, kind text) as $$
  select b.worker_id, b.order_id, o.order_ref, b.kind
  from worker_bookings b join orders o on o.id = b.order_id join workers w on w.id = b.worker_id
  where b.day = p_day and (is_office_role() or w.contractor_id = my_provider_contractor());
$$ language sql stable security definer set search_path = public;
grant execute on function workers_booked_on(date) to authenticated;

drop function if exists dispatch_inspection(uuid, uuid[]);
CREATE OR REPLACE FUNCTION public.dispatch_inspection(p_order_id uuid, p_workers uuid[], p_day date DEFAULT CURRENT_DATE)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare o orders; r text := current_role_name()::text; v_names text; v_who text; v_contractor text; v_msg text;
begin
  select * into o from orders where id = p_order_id for update;
  if o.id is null then raise exception 'الطلب مش موجود'; end if;
  if r is null or r not in ('admin', 'provider_admin') then raise exception 'ده من صلاحية Provider Admin'; end if;
  if r = 'provider_admin' and o.contractor_id is distinct from my_provider_contractor() then
    raise exception 'الطلب ده مش بتاع مقاولك';
  end if;
  if o.stage <> 'working_diagnosis' then raise exception 'الطلب مش في مرحلة المعاينة'; end if;
  if coalesce(array_length(p_workers, 1), 0) = 0 then raise exception 'اختار العمال اللي هيطلعوا المعاينة'; end if;
  if exists (select 1 from unnest(p_workers) w where not exists
      (select 1 from workers x where x.id = w and x.contractor_id = o.contractor_id)) then
    raise exception 'فيه عامل مش تابع للمقاول ده';
  end if;
  select string_agg(name, '، ' order by name) into v_names from workers where id = any(p_workers);
  select nullif(full_name, '') into v_who from profiles where id = auth.uid();
  select name into v_contractor from contractors where id = o.contractor_id;
  perform book_workers(o.id, p_workers, p_day, 'inspection');
  update orders set inspection_team = p_workers, inspection_dispatched_at = now(), inspection_day = coalesce(p_day, current_date) where id = o.id;
  v_msg := 'طلب ' || o.order_ref || ' — ' || coalesce(v_who, 'Provider Admin') || coalesce(' (' || v_contractor || ')', '')
    || ' استلم الطلب والعمالة في طريقها للمعاينة: ' || v_names;
  -- الإشعار يوصل لكل الأدوار المعنية + اللي ضغط الزرار نفسه (تأكيد إن الإشعار اتبعت)
  insert into notifications (user_id, order_id, type, message)
  select id, o.id, 'stage_changed', v_msg from profiles
  where active
    and (role::text = any(array['admin', 'viewer', 'fm_dispatcher', 'fm_admin', 'provider_dispatcher', 'provider_admin', 'opm_site_eng'])
         or id = auth.uid())
    and (role::text not like 'provider%' or contractor_id = o.contractor_id);
  insert into audit_log (order_id, actor_id, action, details)
  values (o.id, auth.uid(), 'inspection_dispatched', jsonb_build_object('workers', v_names));
end;
$function$;
grant execute on function dispatch_inspection(uuid, uuid[], date) to authenticated;

CREATE OR REPLACE FUNCTION public.trg_orders_notify()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_roles text[]; v_text text;
begin
  if new.stage is not distinct from old.stage then
    if new.status::text = 'overdue' and old.status::text <> 'overdue' then
      perform notify_stage_users(array['admin', 'provider_dispatcher', 'provider_admin'],
        new.contractor_id, '⚠️ الطلب رقم ' || new.order_ref || ' تجاوز الوقت المحدد', new.id);
    end if;
    return new;
  end if;

  if new.stage in ('verifying', 'closed', 'cancelled') then
    update order_workers set released_at = now() where order_id = new.id and released_at is null;
    delete from worker_bookings where order_id = new.id and day >= current_date;
  end if;

  case new.stage
    when 'assigned' then v_roles := array['provider_dispatcher']; v_text := 'طلب جديد يحتاج تأكيد مع العميل';
    when 'working_diagnosis' then v_roles := array['provider_admin']; v_text := 'طلب يحتاج معاينة وتشخيص';
    when 'working_client' then v_roles := array['provider_dispatcher']; v_text := 'رجع من Provider Admin — بلّغ العميل';
    when 'collecting_cost' then v_roles := array['fm_admin']; v_text := 'العميل وافق — مطلوب تحصيل التكلفة';
    when 'compensation_approval' then v_roles := array['approver']; v_text := 'مطلوب موافقتك — Compensation أو متابعة بدون دفع';
    when 'ready' then v_roles := array['provider_admin']; v_text := 'مدفوع وجاهز للتشغيل';
    when 'execution' then v_roles := array['provider_admin']; v_text := 'الطلب في مرحلة التنفيذ — ابدأ الشغل وحدّث يوميًا';
    when 'verifying' then v_roles := array['opm_site_eng', 'admin', 'fm_dispatcher', 'fm_admin', 'provider_dispatcher', 'provider_admin', 'viewer'];
      v_text := 'خلص الشغل — في انتظار تأكيد OPM';
    when 'closed' then v_roles := array['admin', 'fm_dispatcher', 'fm_admin', 'provider_dispatcher', 'provider_admin'];
      v_text := 'اتقفل بعد تأكيد المطابقة';
    when 'cancelled' then v_roles := array['admin', 'fm_dispatcher', 'provider_dispatcher', 'provider_admin'];
      v_text := 'اتلغى';
    when 'cancel_approval' then v_roles := array['fm_dispatcher']; v_text := 'Provider Dispatcher طلب إلغاء الطلب — مطلوب موافقتك';
    when 'leakage_approval' then v_roles := array['fm_dispatcher']; v_text := 'Provider Admin طلب تحويل الطلب لـ Leakage Compensations — مطلوب موافقتك';
    when 'leakage' then v_roles := array['zone', 'zone_owner', 'admin', 'fm_dispatcher', 'fm_admin', 'provider_dispatcher', 'provider_admin']; v_text := 'اتحوّل لـ Leakage Compensations — Zone Owners بيتابعوه';
    else v_roles := array['fm_dispatcher']; v_text := 'رجع لمرحلة جديد';
  end case;

  perform notify_stage_users(v_roles, new.contractor_id, 'طلب ' || new.order_ref || ' — ' || v_text, new.id);
  return new;
end;
$function$;
