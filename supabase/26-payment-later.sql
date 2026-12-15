-- 26) تأكيد الدفع بعد المتابعة بدون دفع: FM Admin (أو المدير) يرفع إثبات الدفع ويحوّل الطلب لـ "مدفوع"
-- من غير ما المرحلة تتغير. شغّل الملف ده بعد 24. آمن لو اتشغل أكتر من مرة.

-- إثبات الدفع (POP) يتقبل رفعه من FM Admin حتى بعد مرحلة تحصيل التكلفة، طالما الطلب لسه غير مدفوع
create or replace function can_upload_to_order(p_order uuid, p_kind text, p_stage text) returns boolean as $$
declare o orders; r text := current_role_name()::text;
begin
  select * into o from orders where id = p_order;
  if o.id is null or r is null then return false; end if;
  if r = 'admin' then return true; end if;
  if p_kind = 'pop' then
    return r = 'fm_admin' and (o.stage = 'collecting_cost'
      or (o.stage in ('ready', 'execution', 'verifying', 'closed') and o.payment_status = 'unpaid'));
  end if;
  if p_stage = 'after' then
    return r = 'provider_site_manager' and o.stage = 'execution' and o.contractor_id = my_provider_contractor();
  end if;
  if r = 'fm_dispatcher' then return o.stage = 'new'; end if;
  if r = 'fm_admin' then return o.stage = 'collecting_cost'; end if;
  if r = 'opm_site_eng' then return o.stage = 'verifying'; end if;
  if o.contractor_id is distinct from my_provider_contractor() then return false; end if;
  return (r = 'provider_dispatcher' and o.stage in ('assigned', 'working_client'))
      or (r = 'provider_admin' and o.stage in ('working_diagnosis', 'ready', 'execution'))
      or (r = 'provider_site_manager' and o.stage = 'execution');
end;
$$ language plpgsql stable security definer set search_path = public;
grant execute on function can_upload_to_order(uuid, text, text) to authenticated;

create or replace function confirm_payment(p_order_id uuid, p_note text default null) returns void as $$
declare o orders; r text := current_role_name()::text; v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  select * into o from orders where id = p_order_id for update;
  if o.id is null then raise exception 'الطلب مش موجود'; end if;
  if r is null or r not in ('admin', 'fm_admin') then raise exception 'تأكيد الدفع لـ FM Admin بس'; end if;
  if o.payment_status <> 'unpaid' or o.stage not in ('ready', 'execution', 'verifying', 'closed') then
    raise exception 'الطلب ده مش في حالة تسمح بتأكيد الدفع';
  end if;
  if not exists (select 1 from order_images where order_id = o.id and kind = 'pop' and deleted_at is null) then
    raise exception 'ارفع إثبات الدفع (POP) الأول';
  end if;
  update orders set payment_status = 'paid' where id = o.id;
  insert into audit_log (order_id, actor_id, action, details)
  values (o.id, auth.uid(), 'stage_action', jsonb_build_object('action', 'confirm_payment', 'from', o.stage, 'note', v_note));
end;
$$ language plpgsql security definer set search_path = public;
grant execute on function confirm_payment(uuid, text) to authenticated;
