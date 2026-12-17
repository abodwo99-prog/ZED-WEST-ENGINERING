-- طلبات Leakage Compensations مالهاش دفع: payment_status = 'not_required' عند الموافقة
create or replace function leakage_decide(p_order_id uuid, p_approve boolean, p_note text default null, p_zone text default null) returns void as $$
declare o orders; r text := current_role_name()::text; v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  select * into o from orders where id = p_order_id for update;
  if o.id is null then raise exception 'الطلب مش موجود'; end if;
  if r is null or r not in ('admin', 'fm_dispatcher') then raise exception 'الموافقة دي لـ FM Dispatcher'; end if;
  if o.stage <> 'leakage_approval' then raise exception 'الطلب مش مستني موافقة Leakage'; end if;
  if p_approve then
    update orders set leakage_status = 'new', leakage_zone = nullif(btrim(coalesce(p_zone, '')), ''), leakage_decided_at = now(), stage = 'leakage', payment_status = 'not_required' where id = o.id;
  else
    if v_note is null then raise exception 'اكتب سبب الرفض'; end if;
    update orders set leakage_status = null, review_note = 'رفض تحويل Leakage: ' || v_note, stage = 'working_client' where id = o.id;
  end if;
  insert into audit_log (order_id, actor_id, action, details)
  values (o.id, auth.uid(), 'stage_action', jsonb_build_object('action', case when p_approve then 'leakage_approved' else 'leakage_rejected' end, 'from', o.stage, 'note', v_note));
end;
$$ language plpgsql security definer set search_path = public;
grant execute on function leakage_decide(uuid, boolean, text, text) to authenticated;

-- الطلبات القديمة اللي اتحولت فعلًا
update orders set payment_status = 'not_required'
where leakage_status in ('new', 'in_progress', 'completed') and payment_status <> 'not_required';
