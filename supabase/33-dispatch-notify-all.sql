-- إشعار "العمالة في الطريق للمعاينة" يوصل للكل بما فيهم اللي ضغط الزرار
create or replace function dispatch_inspection(p_order_id uuid, p_workers uuid[]) returns void as $$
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
  update orders set inspection_team = p_workers, inspection_dispatched_at = now() where id = o.id;
  v_msg := 'طلب #' || o.order_number || ' — ' || coalesce(v_who, 'Provider Admin') || coalesce(' (' || v_contractor || ')', '')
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
$$ language plpgsql security definer set search_path = public;
grant execute on function dispatch_inspection(uuid, uuid[]) to authenticated;

-- ------------------------------------------------------------ تحويل Leakage بقى من مرحلة "رد العميل" مع Provider Dispatcher
create or replace function leakage_request(p_order_id uuid, p_reason text) returns void as $$
declare o orders; r text := current_role_name()::text; v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  select * into o from orders where id = p_order_id for update;
  if o.id is null then raise exception 'الطلب مش موجود'; end if;
  if r is null or r not in ('admin', 'provider_dispatcher') then raise exception 'ده من صلاحية Provider Dispatcher'; end if;
  if r = 'provider_dispatcher' and o.contractor_id is distinct from my_provider_contractor() then raise exception 'الطلب ده مش بتاع مقاولك'; end if;
  if o.stage <> 'working_client' then raise exception 'التحويل لـ Leakage من مرحلة رد العميل بس'; end if;
  if v_reason is null then raise exception 'اكتب سبب التحويل'; end if;
  update orders set leakage_status = 'pending_approval', leakage_reason = v_reason, leakage_requested_at = now(), stage = 'leakage_approval' where id = o.id;
  insert into audit_log (order_id, actor_id, action, details)
  values (o.id, auth.uid(), 'stage_action', jsonb_build_object('action', 'leakage_request', 'from', o.stage, 'note', v_reason));
end;
$$ language plpgsql security definer set search_path = public;
grant execute on function leakage_request(uuid, text) to authenticated;

-- الرفض يرجّع الطلب لمرحلة رد العميل (Provider Dispatcher)
create or replace function leakage_decide(p_order_id uuid, p_approve boolean, p_note text default null, p_zone text default null) returns void as $$
declare o orders; r text := current_role_name()::text; v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  select * into o from orders where id = p_order_id for update;
  if o.id is null then raise exception 'الطلب مش موجود'; end if;
  if r is null or r not in ('admin', 'fm_dispatcher') then raise exception 'الموافقة دي لـ FM Dispatcher'; end if;
  if o.stage <> 'leakage_approval' then raise exception 'الطلب مش مستني موافقة Leakage'; end if;
  if p_approve then
    update orders set leakage_status = 'new', leakage_zone = nullif(btrim(coalesce(p_zone, '')), ''), leakage_decided_at = now(), stage = 'leakage' where id = o.id;
  else
    if v_note is null then raise exception 'اكتب سبب الرفض'; end if;
    update orders set leakage_status = null, review_note = 'رفض تحويل Leakage: ' || v_note, stage = 'working_client' where id = o.id;
  end if;
  insert into audit_log (order_id, actor_id, action, details)
  values (o.id, auth.uid(), 'stage_action', jsonb_build_object('action', case when p_approve then 'leakage_approved' else 'leakage_rejected' end, 'from', o.stage, 'note', v_note));
end;
$$ language plpgsql security definer set search_path = public;
grant execute on function leakage_decide(uuid, boolean, text, text) to authenticated;
