-- 38: (أ) إصلاح: ملف 36 كان رجّع صلاحية Provider Admin فقط في كذا دالة -> نرجّع Provider Dispatcher معاها
--     (ب) حجز العمالة بميعاد (بيتفك بعد ساعتين من الميعاد) منفصل عن "العمالة في الطريق"
alter table worker_bookings add column if not exists slot_at timestamptz;
alter table worker_bookings add column if not exists ends_at timestamptz;
update worker_bookings set slot_at = day::timestamptz, ends_at = (day + 1)::timestamptz where slot_at is null;
alter table worker_bookings alter column slot_at set not null;
alter table worker_bookings alter column ends_at set not null;
create index if not exists worker_bookings_slot_idx on worker_bookings (slot_at, ends_at);

drop function if exists book_workers(uuid, uuid[], date, text);
create or replace function book_workers(p_order uuid, p_workers uuid[], p_slot timestamptz, p_kind text) returns void as $$
declare o orders; r text := current_role_name()::text; v_conf text;
  v_slot timestamptz := coalesce(p_slot, now()); v_end timestamptz := coalesce(p_slot, now()) + interval '2 hours';
begin
  select * into o from orders where id = p_order;
  if o.id is null then raise exception 'الطلب مش موجود'; end if;
  if r is null or r not in ('admin', 'provider_admin', 'provider_dispatcher') then raise exception 'الحجز من صلاحية Provider'; end if;
  if r <> 'admin' and o.contractor_id is distinct from my_provider_contractor() then raise exception 'الطلب ده مش بتاع مقاولك'; end if;
  if v_end <= now() then raise exception 'ميعاد الحجز فات'; end if;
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

drop function if exists workers_booked_on(date);
create or replace function workers_booked_between(p_from timestamptz, p_to timestamptz)
returns table(worker_id uuid, order_id uuid, order_ref text, kind text, slot_at timestamptz, ends_at timestamptz) as $$
  select b.worker_id, b.order_id, o.order_ref, b.kind, b.slot_at, b.ends_at
  from worker_bookings b join orders o on o.id = b.order_id join workers w on w.id = b.worker_id
  where b.slot_at < p_to and b.ends_at > p_from and (is_office_role() or w.contractor_id = my_provider_contractor());
$$ language sql stable security definer set search_path = public;
grant execute on function workers_booked_between(timestamptz, timestamptz) to authenticated;

-- حجز العمالة لميعاد المعاينة (من غير إشعار)
create or replace function reserve_workers(p_order uuid, p_workers uuid[], p_slot timestamptz) returns void as $$
declare o orders; r text := current_role_name()::text;
begin
  select * into o from orders where id = p_order for update;
  if o.id is null then raise exception 'الطلب مش موجود'; end if;
  if r is null or r not in ('admin', 'provider_admin', 'provider_dispatcher') then raise exception 'الحجز من صلاحية Provider'; end if;
  if r <> 'admin' and o.contractor_id is distinct from my_provider_contractor() then raise exception 'الطلب ده مش بتاع مقاولك'; end if;
  if o.stage <> 'working_diagnosis' then raise exception 'الطلب مش في مرحلة المعاينة'; end if;
  if p_slot is null then raise exception 'حدد ميعاد المعاينة'; end if;
  if coalesce(array_length(p_workers, 1), 0) = 0 then raise exception 'اختار العمال الأول'; end if;
  perform book_workers(o.id, p_workers, p_slot, 'inspection');
  update orders set inspection_team = p_workers, inspection_at = p_slot where id = o.id;
  insert into audit_log (order_id, actor_id, action, details)
  values (o.id, auth.uid(), 'stage_action', jsonb_build_object('action', 'inspection_reserved', 'slot', p_slot, 'workers', p_workers));
end;
$$ language plpgsql security definer set search_path = public;
grant execute on function reserve_workers(uuid, uuid[], timestamptz) to authenticated;

drop function if exists dispatch_inspection(uuid, uuid[], date);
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
  perform book_workers(o.id, p_workers, case when o.inspection_at is not null and o.inspection_at + interval '2 hours' > now() then o.inspection_at else now() end, 'inspection');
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
    if new.stage = 'cancelled' then delete from worker_bookings where order_id = new.id and ends_at > now(); end if;
  end if;

  case new.stage
    when 'assigned' then v_roles := array['provider_dispatcher']; v_text := 'طلب جديد يحتاج تأكيد مع العميل';
    when 'working_diagnosis' then v_roles := array['provider_admin', 'provider_dispatcher']; v_text := 'طلب يحتاج معاينة وتشخيص';
    when 'working_client' then v_roles := array['provider_dispatcher']; v_text := 'رجع من Provider Admin — بلّغ العميل';
    when 'collecting_cost' then v_roles := array['fm_admin']; v_text := 'العميل وافق — مطلوب تحصيل التكلفة';
    when 'compensation_approval' then v_roles := array['approver']; v_text := 'مطلوب موافقتك — Compensation أو متابعة بدون دفع';
    when 'ready' then v_roles := array['provider_admin', 'provider_dispatcher']; v_text := 'مدفوع وجاهز للتشغيل';
    when 'execution' then v_roles := array['provider_admin', 'provider_dispatcher']; v_text := 'الطلب في مرحلة التنفيذ — ابدأ الشغل وحدّث يوميًا';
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

CREATE OR REPLACE FUNCTION public.leakage_update(p_order_id uuid, p_status text, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    perform notify_stage_users(array['admin', 'fm_dispatcher', 'fm_admin', 'provider_admin', 'provider_dispatcher'], o.contractor_id,
      'طلب ' || o.order_ref || ' — تحديث Leakage من Zone Owner: ' || v_note, o.id);
  end if;
  insert into audit_log (order_id, actor_id, action, details)
  values (o.id, auth.uid(), 'stage_action', jsonb_build_object('action', 'leakage_update', 'status', p_status, 'note', v_note));
end;
$function$;

CREATE OR REPLACE FUNCTION public.log_execution_followup(p_order_id uuid, p_completed boolean, p_next_visit timestamp with time zone DEFAULT NULL::timestamp with time zone, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare o orders; r text := current_role_name()::text; v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  select * into o from orders where id = p_order_id;
  if o.id is null then raise exception 'الطلب مش موجود'; end if;
  if r is null or r not in ('admin', 'provider_dispatcher') then raise exception 'المتابعة اليومية لـ Provider Dispatcher'; end if;
  if r = 'provider_dispatcher' and o.contractor_id is distinct from my_provider_contractor() then
    raise exception 'الطلب ده مش بتاع مقاولك';
  end if;
  if o.stage <> 'execution' then raise exception 'الطلب مش في مرحلة التنفيذ'; end if;
  if not p_completed and p_next_visit is null then raise exception 'حدد هيطلعوا الساعة كام للاستكمال'; end if;
  insert into execution_followups (order_id, followup_date, work_completed, next_visit_at, note, created_by)
  values (o.id, current_date, p_completed, case when p_completed then null else p_next_visit end, v_note, auth.uid())
  on conflict (order_id, followup_date) do update
    set work_completed = excluded.work_completed, next_visit_at = excluded.next_visit_at, note = excluded.note, created_by = excluded.created_by, created_at = now();
  insert into audit_log (order_id, actor_id, action, details)
  values (o.id, auth.uid(), 'execution_followup', jsonb_build_object('completed', p_completed, 'next_visit_at', p_next_visit, 'note', v_note));
  if p_completed then
    perform notify_stage_users(array['provider_admin', 'provider_dispatcher'], o.contractor_id,
      'طلب ' || o.order_ref || ' — Provider Dispatcher بلّغ إن الشغل استكمل: خلّص الطلب (Works Verifying)', o.id);
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.register_link_upload(p_token text, p_url text, p_kind text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare l upload_links; o orders;
begin
  select * into l from upload_links where token = p_token for update;
  if l.token is null or not link_valid(p_token) then raise exception 'اللينك منتهي أو غير صالح'; end if;
  if position('/order-images/link/' || p_token || '/' in p_url) = 0 then raise exception 'مسار الملف غير صحيح'; end if;
  select * into o from orders where id = l.order_id;
  insert into order_images (order_id, stage, url, kind, review_status, via_link)
  values (o.id, 'before', p_url, case when p_kind = 'video' then 'video' else null end, 'pending', true);
  update upload_links set used_count = used_count + 1 where token = p_token;
  perform notify_stage_users(array['admin', 'provider_admin', 'provider_dispatcher'], o.contractor_id,
    'طلب ' || o.order_ref || ' — ملف جديد مرفوع بالرابط بانتظار موافقتك', o.id);
end;
$function$;

CREATE OR REPLACE FUNCTION public.review_upload(p_image_id uuid, p_approve boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare i order_images; o orders; r text := current_role_name()::text;
begin
  select * into i from order_images where id = p_image_id for update;
  if i.id is null then raise exception 'الملف مش موجود'; end if;
  select * into o from orders where id = i.order_id;
  if r is null or r not in ('admin', 'provider_admin', 'provider_dispatcher') then raise exception 'ده من صلاحية Provider Admin'; end if;
  if r in ('provider_admin', 'provider_dispatcher') and o.contractor_id is distinct from my_provider_contractor() then
    raise exception 'الطلب ده مش بتاع مقاولك';
  end if;
  if i.review_status <> 'pending' then raise exception 'الملف ده اتراجع قبل كده'; end if;
  update order_images set review_status = case when p_approve then 'approved' else 'rejected' end,
    reviewed_by = auth.uid(), reviewed_at = now() where id = i.id;
  insert into audit_log (order_id, actor_id, action, details)
  values (o.id, auth.uid(), case when p_approve then 'upload_approved' else 'upload_rejected' end, jsonb_build_object('image_id', i.id));
  if p_approve then
    perform notify_stage_users(array['admin', 'viewer', 'fm_dispatcher', 'fm_admin', 'provider_dispatcher', 'provider_admin', 'opm_site_eng'],
      o.contractor_id, 'طلب ' || o.order_ref || ' — اتضاف ' || case when i.kind = 'video' then 'فيديو' else 'صورة' end || ' جديد بعد موافقة Provider Admin', o.id);
  end if;
end;
$function$;
