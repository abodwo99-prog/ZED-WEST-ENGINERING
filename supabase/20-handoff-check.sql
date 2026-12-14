-- ========================================================================
-- تحديث (20): الطلب ماينفعش يتنقل لمرحلة مالهاش مستخدم مفعّل
-- (مثلاً: إرسال لمقاول مالوش حساب Provider Dispatcher)
-- شغّله بعد 19. Supabase > SQL Editor > New query > الصق الملف كله > Run
-- آمن للإعادة.
-- ========================================================================
create or replace function trg_orders_handoff_check() returns trigger as $$
declare v_role text; v_name text;
begin
  v_role := case new.stage
    when 'assigned' then 'provider_dispatcher'
    when 'working_diagnosis' then 'provider_admin'
    when 'working_client' then 'provider_dispatcher'
    when 'collecting_cost' then 'fm_admin'
    when 'ready' then 'provider_admin'
    when 'execution' then 'provider_site_manager'
    when 'verifying' then 'opm_site_eng'
  end;
  if v_role is null or new.stage = old.stage then return new; end if;

  if not exists (
    select 1 from profiles
    where active and role::text = v_role
      and (v_role not like 'provider%' or contractor_id = new.contractor_id)
  ) then
    v_name := case v_role
      when 'provider_dispatcher' then 'Provider Dispatcher'
      when 'provider_admin' then 'Provider Admin'
      when 'provider_site_manager' then 'Provider On-site Manager'
      when 'fm_admin' then 'FM Admin'
      else 'OPM Site Supervisor' end;
    raise exception 'مفيش حساب % مفعّل يستلم الطلب%. اعمله من شاشة الحسابات.', v_name,
      case when v_role like 'provider%' then ' عند المقاول ده' else '' end;
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public;

drop trigger if exists orders_handoff_check on orders;
create trigger orders_handoff_check before update of stage on orders
for each row execute function trg_orders_handoff_check();
