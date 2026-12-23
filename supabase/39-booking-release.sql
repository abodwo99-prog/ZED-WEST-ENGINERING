-- 39: حجز المعاينة ساعة واحدة + فك يدوي + عمال التنفيذ محجوزين لحد ما الطلب يخلص
create or replace function book_workers(p_order uuid, p_workers uuid[], p_slot timestamptz, p_kind text) returns void as $$
declare o orders; r text := current_role_name()::text; v_conf text;
  v_slot timestamptz := coalesce(p_slot, now()); v_end timestamptz := case when p_kind = 'execution' then 'infinity'::timestamptz else coalesce(p_slot, now()) + interval '1 hour' end;
begin
  select * into o from orders where id = p_order;
  if o.id is null then raise exception 'الطلب مش موجود'; end if;
  if r is null or r not in ('admin', 'provider_admin', 'provider_dispatcher') then raise exception 'الحجز من صلاحية Provider'; end if;
  if r <> 'admin' and o.contractor_id is distinct from my_provider_contractor() then raise exception 'الطلب ده مش بتاع مقاولك'; end if;
  if v_end <> 'infinity' and v_end <= now() then raise exception 'ميعاد الحجز فات'; end if;
  select string_agg(w.name || ' (طلب ' || x.order_ref || ' — ' || to_char(b.slot_at at time zone 'Africa/Cairo', 'DD/MM HH24:MI') || ')', '، ') into v_conf
  from worker_bookings b join workers w on w.id = b.worker_id join orders x on x.id = b.order_id
  where b.worker_id = any(coalesce(p_workers, '{}')) and b.order_id <> p_order and b.slot_at < v_end and b.ends_at > v_slot;
  if v_conf is not null then raise exception 'عمال محجوزين في الميعاد ده على طلبات تانية: %', v_conf; end if;
  delete from worker_bookings where order_id = p_order and kind = p_kind and ends_at > now();
  insert into worker_bookings (worker_id, order_id, day, kind, slot_at, ends_at)
  select unnest(coalesce(p_workers, '{}')), p_order, (v_slot at time zone 'Africa/Cairo')::date, p_kind, v_slot, v_end on conflict do nothing;
end;
$$ language plpgsql security definer set search_path = public;
grant execute on function book_workers(uuid, uuid[], timestamptz, text) to authenticated;

CREATE OR REPLACE FUNCTION public.dispatch_inspection(p_order_id uuid, p_workers uuid[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare o orders; r text := current_role_name()::text; v_names text; v_who text; v_contractor text; v_msg text;
begin
  select * into o from orders where id = p_order_id for update;
  if o.id is null then raise exception 'الطلب مش موجود'; end if;
  if r is null or r not in ('admin', 'provider_admin', 'provider_dispatcher') then raise exception 'ده من صلاحية Provider Admin'; end if;
  if r in ('provider_admin', 'provider_dispatcher') and o.contractor_id is distinct from my_provider_contractor() then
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
  perform book_workers(o.id, p_workers, case when o.inspection_at is not null and o.inspection_at + interval '1 hour' > now() then o.inspection_at else now() end, 'inspection');
  update orders set inspection_team = p_workers, inspection_dispatched_at = now() where id = o.id;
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
grant execute on function dispatch_inspection(uuid, uuid[]) to authenticated;

-- عمال التنفيذ الحاليين: محجوزين لحد ما الطلب يخلص
update worker_bookings b set ends_at = 'infinity'
where b.kind = 'execution' and exists (select 1 from orders o where o.id = b.order_id and o.stage not in ('verifying','closed','cancelled'));
-- حجوزات المعاينة الحالية: ساعة بدل ساعتين
update worker_bookings set ends_at = slot_at + interval '1 hour' where kind = 'inspection' and ends_at > now();

-- فك حجز المعاينة بعد ما تخلص
create or replace function release_inspection_workers(p_order uuid) returns void as $$
declare o orders; r text := current_role_name()::text;
begin
  select * into o from orders where id = p_order;
  if o.id is null then raise exception 'الطلب مش موجود'; end if;
  if r is null or r not in ('admin', 'provider_admin', 'provider_dispatcher') then raise exception 'فك الحجز من صلاحية Provider'; end if;
  if r <> 'admin' and o.contractor_id is distinct from my_provider_contractor() then raise exception 'الطلب ده مش بتاع مقاولك'; end if;
  delete from worker_bookings where order_id = p_order and kind = 'inspection';
  insert into audit_log (order_id, actor_id, action, details)
  values (o.id, auth.uid(), 'stage_action', jsonb_build_object('action', 'inspection_released'));
end;
$$ language plpgsql security definer set search_path = public;
grant execute on function release_inspection_workers(uuid) to authenticated;

-- فك تلقائي: المعاينة تخلص لما الطلب يسيب مرحلة المعاينة، والتنفيذ لما الطلب يخلص أو يتلغي
create or replace function trg_orders_release_bookings() returns trigger as $$
begin
  if new.stage is distinct from old.stage then
    if new.stage in ('verifying', 'closed', 'cancelled') then
      delete from worker_bookings where order_id = new.id;
    elsif old.stage = 'working_diagnosis' then
      delete from worker_bookings where order_id = new.id and kind = 'inspection';
    end if;
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public;
drop trigger if exists orders_release_bookings on orders;
create trigger orders_release_bookings after update of stage on orders for each row execute function trg_orders_release_bookings();
