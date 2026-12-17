-- 32) صلاحية دخول شاشة Zone Owner لأي مستخدم (علامة على الحساب) + حماية العلامات من التعديل الذاتي
-- المدير يعلّم الحساب من شاشة الحسابات. دور Zone Owner لسه شغال زي ما هو. شغّله بعد 31. آمن للإعادة.

alter table profiles add column if not exists zone_access boolean not null default false;

create or replace function has_zone_access() returns boolean as $$
  select coalesce((select active and (role::text = 'zone_owner' or zone_access) from profiles where id = auth.uid()), false);
$$ language sql stable security definer set search_path = public;
grant execute on function has_zone_access() to authenticated;

-- علامات الصلاحيات (zone_access و is_approver) المدير بس هو اللي يغيّرها
create or replace function trg_profiles_protect_flags() returns trigger as $$
begin
  if auth.uid() is not null and coalesce(current_role_name()::text, '') <> 'admin'
     and (new.zone_access is distinct from old.zone_access or new.is_approver is distinct from old.is_approver) then
    raise exception 'تعديل الصلاحيات للمدير بس';
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public;
drop trigger if exists profiles_protect_flags on profiles;
create trigger profiles_protect_flags before update on profiles for each row execute function trg_profiles_protect_flags();

drop policy if exists orders_select_zone on orders;
create policy orders_select_zone on orders for select to authenticated
  using (has_zone_access() and leakage_status in ('new', 'in_progress', 'completed'));

-- الإشعارات: 'zone' = أصحاب علامة zone_access
create or replace function notify_stage_users(p_roles text[], p_contractor uuid, p_message text, p_order uuid)
returns void as $$
  insert into notifications (user_id, order_id, type, message)
  select id, p_order, 'stage_changed', p_message from profiles
  where active and id is distinct from auth.uid()
    and (role::text = any(p_roles) or ('approver' = any(p_roles) and is_approver_profile(id)) or ('zone' = any(p_roles) and zone_access))
    and (role::text not like 'provider%' or contractor_id = p_contractor);
$$ language sql security definer set search_path = public;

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
    when 'leakage' then v_roles := array['zone', 'zone_owner', 'admin', 'fm_dispatcher', 'fm_admin', 'provider_dispatcher', 'provider_admin']; v_text := 'اتحوّل لـ Leakage Compensations — Zone Owners بيتابعوه';
    else v_roles := array['fm_dispatcher']; v_text := 'رجع لمرحلة جديد';
  end case;

  perform notify_stage_users(v_roles, new.contractor_id, 'طلب #' || new.order_number || ' — ' || v_text, new.id);
  return new;
end;
$$ language plpgsql security definer set search_path = public;

create or replace function leakage_update(p_order_id uuid, p_status text, p_note text default null) returns void as $$
declare o orders; r text := current_role_name()::text; v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  select * into o from orders where id = p_order_id for update;
  if o.id is null then raise exception 'الطلب مش موجود'; end if;
  if r is null or (r <> 'admin' and not has_zone_access()) then raise exception 'ده من صلاحية Zone Owner'; end if;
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

create or replace function order_activity(p_order_id uuid)
returns table (id uuid, action text, details jsonb, actor_label text, created_at timestamptz) as $$
begin
  if not is_office_role() and not exists (
    select 1 from orders o where o.id = p_order_id and o.stage <> 'new' and o.contractor_id = my_provider_contractor()
  ) and not exists (
    select 1 from orders o where o.id = p_order_id and has_zone_access()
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
