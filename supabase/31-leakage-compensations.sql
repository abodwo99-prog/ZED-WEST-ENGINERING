-- 31) مرحلة Leakage Compensations + دور Zone Owner
-- Provider Admin (من المعاينة) يطلب التحويل ← FM Dispatcher يوافق ← Zone Owners يتابعوا الشغل ويقفلوه.
-- شغّله بعد 30. ملف إضافي — آمن لو اتشغل أكتر من مرة.

alter type user_role add value if not exists 'zone_owner';

alter table orders add column if not exists leakage_status text check (leakage_status in ('pending_approval', 'new', 'in_progress', 'completed'));
alter table orders add column if not exists leakage_reason text;
alter table orders add column if not exists leakage_zone text;
alter table orders add column if not exists leakage_requested_at timestamptz;
alter table orders add column if not exists leakage_decided_at timestamptz;

alter table orders drop constraint if exists orders_stage_check;
alter table orders add constraint orders_stage_check check (stage in (
  'new', 'assigned', 'working_diagnosis', 'working_client', 'collecting_cost',
  'compensation_approval', 'ready', 'execution', 'verifying', 'closed', 'cancelled',
  'leakage_approval', 'leakage'));

-- Zone Owner يشوف طلبات الـ Leakage المعتمدة بس
drop policy if exists orders_select_zone on orders;
create policy orders_select_zone on orders for select to authenticated
  using (current_role_name()::text = 'zone_owner' and leakage_status in ('new', 'in_progress', 'completed'));

create or replace function trg_orders_notify() returns trigger as $$
declare v_roles text[]; v_text text;
begin
  if new.stage is not distinct from old.stage then
    if new.status::text = 'overdue' and old.status::text <> 'overdue' then
      perform notify_stage_users(array['admin', 'provider_dispatcher', 'provider_admin'],
        new.contractor_id, '⚠️ الطلب رقم ' || new.order_number || ' تجاوز الوقت المحدد', new.id);
    end if;
    return new;
  end if;

  if new.stage in ('verifying', 'closed', 'cancelled') then
    update order_workers set released_at = now() where order_id = new.id and released_at is null;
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
    when 'leakage_approval' then v_roles := array['fm_dispatcher']; v_text := 'Provider Admin طلب تحويل الطلب لـ Leakage Compensations — مطلوب موافقتك';
    when 'leakage' then v_roles := array['zone_owner', 'admin', 'fm_dispatcher', 'fm_admin', 'provider_dispatcher', 'provider_admin']; v_text := 'اتحوّل لـ Leakage Compensations — Zone Owners بيتابعوه';
    else v_roles := array['fm_dispatcher']; v_text := 'رجع لمرحلة جديد';
  end case;

  perform notify_stage_users(v_roles, new.contractor_id, 'طلب #' || new.order_number || ' — ' || v_text, new.id);
  return new;
end;
$$ language plpgsql security definer set search_path = public;

create or replace function leakage_request(p_order_id uuid, p_reason text) returns void as $$
declare o orders; r text := current_role_name()::text; v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  select * into o from orders where id = p_order_id for update;
  if o.id is null then raise exception 'الطلب مش موجود'; end if;
  if r is null or r not in ('admin', 'provider_admin') then raise exception 'ده من صلاحية Provider Admin'; end if;
  if r = 'provider_admin' and o.contractor_id is distinct from my_provider_contractor() then raise exception 'الطلب ده مش بتاع مقاولك'; end if;
  if o.stage <> 'working_diagnosis' then raise exception 'التحويل لـ Leakage من مرحلة المعاينة بس'; end if;
  if v_reason is null then raise exception 'اكتب سبب التحويل'; end if;
  update orders set leakage_status = 'pending_approval', leakage_reason = v_reason, leakage_requested_at = now(), stage = 'leakage_approval' where id = o.id;
  insert into audit_log (order_id, actor_id, action, details)
  values (o.id, auth.uid(), 'stage_action', jsonb_build_object('action', 'leakage_request', 'from', o.stage, 'note', v_reason));
end;
$$ language plpgsql security definer set search_path = public;
grant execute on function leakage_request(uuid, text) to authenticated;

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
    update orders set leakage_status = null, review_note = 'رفض تحويل Leakage: ' || v_note, stage = 'working_diagnosis' where id = o.id;
  end if;
  insert into audit_log (order_id, actor_id, action, details)
  values (o.id, auth.uid(), 'stage_action', jsonb_build_object('action', case when p_approve then 'leakage_approved' else 'leakage_rejected' end, 'from', o.stage, 'note', v_note));
end;
$$ language plpgsql security definer set search_path = public;
grant execute on function leakage_decide(uuid, boolean, text, text) to authenticated;

create or replace function leakage_update(p_order_id uuid, p_status text, p_note text default null) returns void as $$
declare o orders; r text := current_role_name()::text; v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  select * into o from orders where id = p_order_id for update;
  if o.id is null then raise exception 'الطلب مش موجود'; end if;
  if r is null or r not in ('admin', 'zone_owner') then raise exception 'ده من صلاحية Zone Owner'; end if;
  if o.stage <> 'leakage' then raise exception 'الطلب مش في مرحلة Leakage Compensations'; end if;
  if p_status not in ('in_progress', 'completed') then raise exception 'حالة غير صحيحة'; end if;
  if p_status = 'in_progress' and v_note is null then raise exception 'اكتب تحديث الشغل'; end if;
  if p_status = 'completed' then
    update orders set leakage_status = 'completed', execution_notes = coalesce(v_note, execution_notes), stage = 'closed' where id = o.id;
  else
    update orders set leakage_status = 'in_progress' where id = o.id;
    perform notify_stage_users(array['admin', 'fm_dispatcher', 'fm_admin', 'provider_admin'], o.contractor_id,
      'طلب #' || o.order_number || ' — تحديث Leakage من Zone Owner: ' || v_note, o.id);
  end if;
  insert into audit_log (order_id, actor_id, action, details)
  values (o.id, auth.uid(), 'stage_action', jsonb_build_object('action', 'leakage_update', 'status', p_status, 'note', v_note));
end;
$$ language plpgsql security definer set search_path = public;
grant execute on function leakage_update(uuid, text, text) to authenticated;

-- Zone Owner يقدر يشوف سجل نشاط طلبات الـ Leakage المعتمدة
create or replace function order_activity(p_order_id uuid)
returns table (id uuid, action text, details jsonb, actor_label text, created_at timestamptz) as $$
begin
  if not is_office_role() and not exists (
    select 1 from orders o where o.id = p_order_id and o.stage <> 'new' and o.contractor_id = my_provider_contractor()
  ) and not exists (
    select 1 from orders o where o.id = p_order_id and current_role_name()::text = 'zone_owner'
      and o.leakage_status in ('new', 'in_progress', 'completed')
  ) then
    raise exception 'غير مصرح';
  end if;
  return query
    select al.id, al.action, al.details, coalesce(al.actor_name, user_label(al.actor_id)), al.created_at
    from audit_log al where al.order_id = p_order_id order by al.created_at;
end;
$$ language plpgsql stable security definer set search_path = public;

notify pgrst, 'reload schema';
